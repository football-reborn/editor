// The browser tests' stand-in hosts: a local HTTP proxy that tunnels the known HTTPS hosts to a self-signed HTTPS server of
// its own and refuses every other host, so nothing reaches the real network.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'

const run = promisify(execFile)

export type HostHandler = (request: IncomingMessage, response: ServerResponse) => void | Promise<void>
export type HostTarget = HostHandler | number

export interface Hosts {
  proxy: string
  refused: string[]
  close(): Promise<void>
}

function hostOf(header: string | undefined): string {
  if (!header) return ''
  const trimmed = header.trim().toLowerCase()
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']')
    return end === -1 ? trimmed : trimmed.slice(0, end + 1)
  }
  const colon = trimmed.indexOf(':')
  return colon === -1 ? trimmed : trimmed.slice(0, colon)
}

function listen(server: http.Server | https.Server, name: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const failed = (err: Error): void => reject(err)
    server.once('error', failed)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', failed)
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error(`${name} has no port`))
        return
      }
      resolve(address.port)
    })
  })
}

function forward(port: number, request: IncomingMessage, response: ServerResponse): void {
  const headers = { ...request.headers, host: `127.0.0.1:${port}` }
  const upstream = http.request({
    host: '127.0.0.1',
    port,
    method: request.method,
    path: request.url,
    headers,
  }, (incoming) => {
    const status = incoming.statusCode ?? 502
    if (incoming.statusMessage === undefined) response.writeHead(status, incoming.rawHeaders)
    else response.writeHead(status, incoming.statusMessage, incoming.rawHeaders)
    incoming.pipe(response)
  })
  upstream.on('error', () => {
    if (!response.headersSent) response.writeHead(502)
    response.end()
  })
  request.on('aborted', () => upstream.destroy())
  request.pipe(upstream)
}

/** Starts the proxy and its HTTPS server for the named hosts; a handler answers directly, a port is forwarded to on 127.0.0.1. */
export async function startHosts(hosts: Record<string, HostTarget>): Promise<Hosts> {
  const targets = new Map<string, HostTarget>()
  for (const [name, target] of Object.entries(hosts)) targets.set(name.toLowerCase(), target)
  const names = [...targets.keys()]
  const san = (names.length > 0 ? names : ['footballreborn.test']).map((name) => `DNS:${name}`).join(',')
  const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fr-hosts-'))
  const keyFile = path.join(folder, 'key.pem')
  const certFile = path.join(folder, 'cert.pem')
  const refused: string[] = []
  const sockets = new Set<Duplex>()
  let proxyServer: http.Server | null = null
  let secureServer: https.Server | null = null

  const track = (socket: Duplex): void => {
    sockets.add(socket)
    socket.on('close', () => { sockets.delete(socket) })
  }

  try {
    await run('openssl', [
      'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2',
      '-subj', '/CN=footballreborn.test', '-addext', `subjectAltName=${san}`,
      '-keyout', keyFile, '-out', certFile,
    ])
    const key = await fs.promises.readFile(keyFile)
    const cert = await fs.promises.readFile(certFile)

    secureServer = https.createServer({ key, cert }, (request, response) => {
      const host = hostOf(request.headers.host)
      const target = targets.get(host)
      if (target === undefined) {
        response.writeHead(502)
        response.end()
        return
      }
      if (typeof target === 'function') {
        void Promise.resolve().then(() => target(request, response)).catch(() => {
          if (!response.headersSent) response.writeHead(500)
          response.end()
        })
        return
      }
      forward(target, request, response)
    })
    secureServer.on('connection', track)
    const securePort = await listen(secureServer, 'the HTTPS server')

    proxyServer = http.createServer((_request, response) => {
      response.writeHead(502)
      response.end()
    })
    proxyServer.on('connection', track)
    proxyServer.on('connect', (request, clientSocket, head) => {
      const name = hostOf(request.url)
      if (!targets.has(name)) {
        refused.push(name)
        clientSocket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        return
      }
      track(clientSocket)
      const upstream = net.connect({ host: '127.0.0.1', port: securePort }, () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (head.length > 0) upstream.write(head)
        upstream.pipe(clientSocket)
        clientSocket.pipe(upstream)
      })
      track(upstream)
      upstream.on('error', () => { clientSocket.destroy() })
      clientSocket.on('error', () => { upstream.destroy() })
      clientSocket.on('close', () => { upstream.destroy() })
    })
    const proxyPort = await listen(proxyServer, 'the proxy')
    const close = async (): Promise<void> => {
      for (const socket of sockets) socket.destroy()
      const stopped = (server: http.Server | https.Server | null): Promise<void> => new Promise((resolve) => {
        if (!server || !server.listening) {
          resolve()
          return
        }
        server.close(() => resolve())
      })
      await Promise.all([stopped(proxyServer), stopped(secureServer)])
      await fs.promises.rm(folder, { recursive: true, force: true })
    }
    return { proxy: `http://127.0.0.1:${proxyPort}`, refused, close }
  } catch (err) {
    for (const socket of sockets) socket.destroy()
    proxyServer?.close()
    secureServer?.close()
    await fs.promises.rm(folder, { recursive: true, force: true })
    throw err
  }
}

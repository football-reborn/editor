// The English name of every country code of the format's schema; a test checks each code has a name and that living countries
// have distinct names. A code the table lacks is shown as written.
import { listOf } from '../core/format.ts'

export const COUNTRY_CODES: readonly string[] = listOf('person', 'nationality')

export const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  ALB: 'Albania', AND: 'Andorra', ARM: 'Armenia', AUT: 'Austria', AZE: 'Azerbaijan', BLR: 'Belarus', BEL: 'Belgium',
  BIH: 'Bosnia and Herzegovina', BUL: 'Bulgaria', CRO: 'Croatia', CYP: 'Cyprus', CZE: 'Czechia', DEN: 'Denmark', ENG: 'England',
  EST: 'Estonia', FRO: 'Faroe Islands', FIN: 'Finland', FRA: 'France', GEO: 'Georgia', GER: 'Germany', GIB: 'Gibraltar',
  GRE: 'Greece', HUN: 'Hungary', ISL: 'Iceland', ISR: 'Israel', ITA: 'Italy', KAZ: 'Kazakhstan', KVX: 'Kosovo', LVA: 'Latvia',
  LIE: 'Liechtenstein', LTU: 'Lithuania', LUX: 'Luxembourg', MLT: 'Malta', MDA: 'Moldova', MNE: 'Montenegro', NED: 'Netherlands',
  MKD: 'North Macedonia', NIR: 'Northern Ireland', NOR: 'Norway', POL: 'Poland', POR: 'Portugal', IRL: 'Republic of Ireland',
  ROU: 'Romania', RUS: 'Russia', SMR: 'San Marino', SCO: 'Scotland', SRB: 'Serbia', SVK: 'Slovakia', SVN: 'Slovenia', ESP: 'Spain',
  SWE: 'Sweden', SUI: 'Switzerland', TUR: 'Türkiye', UKR: 'Ukraine', WAL: 'Wales',
  ARG: 'Argentina', BOL: 'Bolivia', BRA: 'Brazil', CHI: 'Chile', COL: 'Colombia', ECU: 'Ecuador', PAR: 'Paraguay', PER: 'Peru',
  URU: 'Uruguay', VEN: 'Venezuela',
  AIA: 'Anguilla', ATG: 'Antigua and Barbuda', ARU: 'Aruba', BAH: 'Bahamas', BRB: 'Barbados', BLZ: 'Belize', BER: 'Bermuda',
  VGB: 'British Virgin Islands', CAN: 'Canada', CAY: 'Cayman Islands', CRC: 'Costa Rica', CUB: 'Cuba', CUW: 'Curaçao',
  DMA: 'Dominica', DOM: 'Dominican Republic', SLV: 'El Salvador', GRN: 'Grenada', GUA: 'Guatemala', GUY: 'Guyana', HAI: 'Haiti',
  HON: 'Honduras', JAM: 'Jamaica', MEX: 'Mexico', MSR: 'Montserrat', NCA: 'Nicaragua', PAN: 'Panama', PUR: 'Puerto Rico',
  SKN: 'Saint Kitts and Nevis', LCA: 'Saint Lucia', VIN: 'Saint Vincent and the Grenadines', SUR: 'Suriname',
  TRI: 'Trinidad and Tobago', TCA: 'Turks and Caicos Islands', USA: 'United States', VIR: 'US Virgin Islands',
  ALG: 'Algeria', ANG: 'Angola', BEN: 'Benin', BOT: 'Botswana', BFA: 'Burkina Faso', BDI: 'Burundi', CPV: 'Cape Verde',
  CMR: 'Cameroon', CTA: 'Central African Republic', CHA: 'Chad', COM: 'Comoros', CGO: 'Congo', COD: 'DR Congo', DJI: 'Djibouti',
  EGY: 'Egypt', EQG: 'Equatorial Guinea', ERI: 'Eritrea', SWZ: 'Eswatini', ETH: 'Ethiopia', GAB: 'Gabon', GAM: 'Gambia',
  GHA: 'Ghana', GUI: 'Guinea', GNB: 'Guinea-Bissau', CIV: "Côte d'Ivoire", KEN: 'Kenya', LES: 'Lesotho', LBR: 'Liberia',
  LBY: 'Libya', MAD: 'Madagascar', MWI: 'Malawi', MLI: 'Mali', MTN: 'Mauritania', MRI: 'Mauritius', MAR: 'Morocco',
  MOZ: 'Mozambique', NAM: 'Namibia', NIG: 'Niger', NGA: 'Nigeria', RWA: 'Rwanda', STP: 'São Tomé and Príncipe', SEN: 'Senegal',
  SEY: 'Seychelles', SLE: 'Sierra Leone', SOM: 'Somalia', RSA: 'South Africa', SSD: 'South Sudan', SDN: 'Sudan', TAN: 'Tanzania',
  TOG: 'Togo', TUN: 'Tunisia', UGA: 'Uganda', ZAM: 'Zambia', ZIM: 'Zimbabwe',
  AFG: 'Afghanistan', AUS: 'Australia', BHR: 'Bahrain', BAN: 'Bangladesh', BHU: 'Bhutan', BRU: 'Brunei', CAM: 'Cambodia',
  CHN: 'China', TPE: 'Chinese Taipei', GUM: 'Guam', HKG: 'Hong Kong', IND: 'India', IDN: 'Indonesia', IRN: 'Iran', IRQ: 'Iraq',
  JPN: 'Japan', JOR: 'Jordan', KOR: 'South Korea', PRK: 'North Korea', KUW: 'Kuwait', KGZ: 'Kyrgyzstan', LAO: 'Laos',
  LBN: 'Lebanon', MAC: 'Macau', MAS: 'Malaysia', MDV: 'Maldives', MNG: 'Mongolia', MYA: 'Myanmar', NEP: 'Nepal', OMA: 'Oman',
  PAK: 'Pakistan', PLE: 'Palestine', PHI: 'Philippines', QAT: 'Qatar', KSA: 'Saudi Arabia', SGP: 'Singapore', SRI: 'Sri Lanka',
  SYR: 'Syria', TJK: 'Tajikistan', THA: 'Thailand', TLS: 'Timor-Leste', TKM: 'Turkmenistan', UAE: 'United Arab Emirates',
  UZB: 'Uzbekistan', VIE: 'Vietnam', YEM: 'Yemen',
  ASA: 'American Samoa', COK: 'Cook Islands', FIJ: 'Fiji', NCL: 'New Caledonia', NZL: 'New Zealand', PNG: 'Papua New Guinea',
  SAM: 'Samoa', SOL: 'Solomon Islands', TAH: 'Tahiti', TGA: 'Tonga', VAN: 'Vanuatu',
  URS: 'Soviet Union', YUG: 'Yugoslavia', TCH: 'Czechoslovakia', GDR: 'East Germany', FRG: 'West Germany',
  SCG: 'Serbia and Montenegro', CIS: 'Commonwealth of Independent States', ZAI: 'Zaire', ANT: 'Netherlands Antilles',
  DEI: 'Dutch East Indies', SAA: 'Saarland', MON: 'Monaco',
}

/** Codes of teams that no longer exist; two of them may share a name with a living country. */
export const HISTORIC_COUNTRIES: ReadonlySet<string> = new Set([
  'URS', 'YUG', 'TCH', 'GDR', 'FRG', 'SCG', 'CIS', 'ZAI', 'ANT', 'DEI', 'SAA',
])

/** The country's English name, or the code itself when the table lacks it. */
export const countryName = (code: string): string => COUNTRY_NAMES[code] ?? code

-- Staging only. Do NOT run on production.
--
-- Whitelists every country in the Giga Meter app's country picker on the
-- staging database and gives each one 5 test schools, so testers no longer
-- need a whitelist request (and test IDs) before trying the staging app.
--
-- What it does, all inside one transaction:
--   1. Adds a `country` row for each picker country that has none. The id is
--      the Giga Maps country id, as in country-insert-script.sql. iso3_format
--      is left empty on purpose: Giga Maps' nightly School Master sync imports
--      every school of any country row that has it, which we do not want here.
--   2. Adds a `dailycheckapp_country` row (the whitelist) for each picker
--      country that is not whitelisted yet.
--   3. Adds 5 test schools (<Country>TestSchool1..5) to each picker country
--      that has fewer than 5 test IDs today. Countries whose name would give
--      a long ID use their 2-letter code instead (GBTestSchool1). Giga IDs are
--      made from the country code and number, so they are the same on every run.
--
-- Safe to run more than once: every step skips rows that already exist.
-- Existing rows are never changed or deleted.
--
-- It stops straight away unless the database name contains "stg" (and not
-- "prd" or "prod").
--
-- It ends with ROLLBACK so a first run only shows what would change (only the
-- id counters move even then, which is harmless). Replace ROLLBACK with
-- COMMIT at the bottom to apply it. The last query lists any picker country
-- that still lacks a country row or 5 live test IDs.
--
-- Country list: the app's picker (248 countries). Ids, names and ISO3 codes:
-- Giga Maps `locations_country`.

BEGIN;

DO $$
BEGIN
  IF current_database() NOT LIKE '%stg%' OR current_database() ~* '(prd|prod)' THEN
    RAISE EXCEPTION 'Staging only. This is database "%".', current_database();
  END IF;
END
$$;

CREATE TEMP TABLE picker_country (
  code       text PRIMARY KEY,
  iso3       text NOT NULL,
  maps_id    bigint NOT NULL,
  name       text NOT NULL,   -- name used by Giga Maps
  label      text NOT NULL,   -- name shown in the app's picker
  id_prefix  text NOT NULL    -- start of the test school IDs
) ON COMMIT DROP;

INSERT INTO picker_country (code, iso3, maps_id, name, label, id_prefix) VALUES
  ('AD', 'AND', 236, 'Andorra', 'Andorra', 'Andorra'),
  ('AE', 'ARE', 224, 'United Arab Emirates', 'United Arab Emirates', 'AE'),
  ('AF', 'AFG', 24, 'Afghanistan', 'Afghanistan', 'Afghanistan'),
  ('AG', 'ATG', 238, 'Antigua and Barbuda', 'Antigua and Barbuda', 'AG'),
  ('AI', 'AIA', 222, 'Anguilla', 'Anguilla', 'Anguilla'),
  ('AL', 'ALB', 178, 'Albania', 'Albania', 'Albania'),
  ('AM', 'ARM', 187, 'Armenia', 'Armenia', 'Armenia'),
  ('AO', 'AGO', 89, 'Angola', 'Angola', 'Angola'),
  ('AQ', 'ATA', 226, 'Antarctica', 'Antarctica', 'Antarctica'),
  ('AR', 'ARG', 143, 'Argentina', 'Argentina', 'Argentina'),
  ('AT', 'AUT', 240, 'Austria', 'Austria', 'Austria'),
  ('AU', 'AUS', 239, 'Australia', 'Australia', 'Australia'),
  ('AW', 'ABW', 220, 'Aruba', 'Aruba', 'Aruba'),
  ('AX', 'ALA', 223, 'Åland Islands', 'Aland Islands', 'AlandIslands'),
  ('AZ', 'AZE', 188, 'Azerbaijan', 'Azerbaijan', 'Azerbaijan'),
  ('BA', 'BIH', 200, 'Bosnia and Herzegovina', 'Bosnia and Herzegovina', 'BA'),
  ('BB', 'BRB', 134, 'Barbados', 'Barbados', 'Barbados'),
  ('BD', 'BGD', 53, 'Bangladesh', 'Bangladesh', 'Bangladesh'),
  ('BE', 'BEL', 241, 'Belgium', 'Belgium', 'Belgium'),
  ('BF', 'BFA', 46, 'Burkina Faso', 'Burkina Faso', 'BurkinaFaso'),
  ('BG', 'BGR', 167, 'Bulgaria', 'Bulgaria', 'Bulgaria'),
  ('BH', 'BHR', 243, 'Bahrain', 'Bahrain', 'Bahrain'),
  ('BI', 'BDI', 141, 'Burundi', 'Burundi', 'Burundi'),
  ('BJ', 'BEN', 152, 'Benin', 'Benin', 'Benin'),
  ('BL', 'BLM', 244, 'Saint Barthélemy', 'Saint Barthelemy', 'SaintBarthelemy'),
  ('BM', 'BMU', 237, 'Bermuda', 'Bermuda', 'Bermuda'),
  ('BN', 'BRN', 221, 'Brunei Darussalam', 'Brunei Darussalam', 'BN'),
  ('BO', 'BOL', 40, 'Bolivia (Plurinational State of)', 'Bolivia (Plurinational State of)', 'BO'),
  ('BQ', 'BES', 242, 'Bonaire', 'Bonaire', 'Bonaire'),
  ('BR', 'BRA', 144, 'Brazil', 'Brazil', 'Brazil'),
  ('BS', 'BHS', 228, 'Bahamas', 'Bahamas', 'Bahamas'),
  ('BT', 'BTN', 176, 'Bhutan', 'Bhutan', 'Bhutan'),
  ('BV', 'BVT', 245, 'Bouvet Island', 'Bouvet Island', 'BouvetIsland'),
  ('BW', 'BWA', 201, 'Botswana', 'Botswana', 'Botswana'),
  ('BY', 'BLR', 172, 'Belarus', 'Belarus', 'Belarus'),
  ('BZ', 'BLZ', 191, 'Belize', 'Belize', 'Belize'),
  ('CA', 'CAN', 229, 'Canada', 'Canada', 'Canada'),
  ('CC', 'CCK', 246, 'Cocos (Keeling) Islands', 'Cocos (Keeling) Islands', 'CC'),
  ('CD', 'COD', 28, 'Democratic Republic of the Congo', 'Democratic Republic of the Congo', 'CD'),
  ('CF', 'CAF', 148, 'Central African Republic', 'Central African Republic', 'CF'),
  ('CG', 'COG', 157, 'Congo', 'Congo', 'Congo'),
  ('CH', 'CHE', 230, 'Switzerland', 'Switzerland', 'Switzerland'),
  ('CI', 'CIV', 50, 'Côte d''Ivoire', 'Cote d''Ivoire', 'CoteDIvoire'),
  ('CK', 'COK', 231, 'Cook Islands', 'Cook Islands', 'CookIslands'),
  ('CL', 'CHL', 182, 'Chile', 'Chile', 'Chile'),
  ('CM', 'CMR', 127, 'Cameroon', 'Cameroon', 'Cameroon'),
  ('CN', 'CHN', 3, 'China', 'China', 'China'),
  ('CO', 'COL', 147, 'Colombia', 'Colombia', 'Colombia'),
  ('CR', 'CRI', 192, 'Costa Rica', 'Costa Rica', 'CostaRica'),
  ('CU', 'CUB', 203, 'Cuba', 'Cuba', 'Cuba'),
  ('CV', 'CPV', 159, 'Cabo Verde', 'Cabo Verde', 'CaboVerde'),
  ('CW', 'CUW', 247, 'Curaçao', 'Curacao', 'Curacao'),
  ('CX', 'CXR', 232, 'Christmas Island', 'Christmas Island', 'ChristmasIsland'),
  ('CY', 'CYP', 233, 'Cyprus', 'Cyprus', 'Cyprus'),
  ('CZ', 'CZE', 213, 'Czechia', 'Czechia', 'Czechia'),
  ('DE', 'DEU', 214, 'Germany', 'Germany', 'Germany'),
  ('DJ', 'DJI', 129, 'Djibouti', 'Djibouti', 'Djibouti'),
  ('DK', 'DNK', 234, 'Denmark', 'Denmark', 'Denmark'),
  ('DM', 'DMA', 249, 'Dominica', 'Dominica', 'Dominica'),
  ('DO', 'DOM', 185, 'Dominican Republic', 'Dominican Republic', 'DO'),
  ('DZ', 'DZA', 198, 'Algeria', 'Algeria', 'Algeria'),
  ('EC', 'ECU', 145, 'Ecuador', 'Ecuador', 'Ecuador'),
  ('EE', 'EST', 217, 'Estonia', 'Estonia', 'Estonia'),
  ('EG', 'EGY', 156, 'Egypt', 'Egypt', 'Egypt'),
  ('EH', 'ESH', 215, 'Western Sahara', 'Western Sahara', 'WesternSahara'),
  ('ER', 'ERI', 142, 'Eritrea', 'Eritrea', 'Eritrea'),
  ('ES', 'ESP', 216, 'Spain', 'Spain', 'Spain'),
  ('ET', 'ETH', 35, 'Ethiopia', 'Ethiopia', 'Ethiopia'),
  ('FI', 'FIN', 218, 'Finland', 'Finland', 'Finland'),
  ('FJ', 'FJI', 250, 'Fiji', 'Fiji', 'Fiji'),
  ('FK', 'FLK', 251, 'Falkland Islands (Malvinas)', 'Falkland Islands (Malvinas)', 'FK'),
  ('FM', 'FSM', 254, 'Micronesia (Federated States of)', 'Micronesia (Federated States of)', 'FM'),
  ('FO', 'FRO', 253, 'Faroe Islands', 'Faroe Islands', 'FaroeIslands'),
  ('FR', 'FRA', 252, 'France', 'France', 'France'),
  ('GA', 'GAB', 160, 'Gabon', 'Gabon', 'Gabon'),
  ('GB', 'GBR', 255, 'United Kingdom of Great Britain & Northern Ireland', 'United Kingdom of Great Britain & Northern Ireland', 'GB'),
  ('GD', 'GRD', 258, 'Grenada', 'Grenada', 'Grenada'),
  ('GE', 'GEO', 205, 'Georgia', 'Georgia', 'Georgia'),
  ('GF', 'GUF', 259, 'French Guiana', 'French Guiana', 'FrenchGuiana'),
  ('GG', 'GGY', 256, 'Guernsey', 'Guernsey', 'Guernsey'),
  ('GH', 'GHA', 149, 'Ghana', 'Ghana', 'Ghana'),
  ('GI', 'GIB', 257, 'Gibraltar', 'Gibraltar', 'Gibraltar'),
  ('GL', 'GRL', 235, 'Greenland', 'Greenland', 'Greenland'),
  ('GM', 'GMB', 162, 'Gambia', 'Gambia', 'Gambia'),
  ('GN', 'GIN', 54, 'Guinea', 'Guinea', 'Guinea'),
  ('GP', 'GLP', 261, 'Guadeloupe', 'Guadeloupe', 'Guadeloupe'),
  ('GQ', 'GNQ', 158, 'Equatorial Guinea', 'Equatorial Guinea', 'GQ'),
  ('GR', 'GRC', 190, 'Greece', 'Greece', 'Greece'),
  ('GS', 'SGS', 281, 'South Georgia and the South Sandwich Islands', 'South Georgia and the South Sandwich Islands', 'GS'),
  ('GT', 'GTM', 193, 'Guatemala', 'Guatemala', 'Guatemala'),
  ('GU', 'GUM', 260, 'Guam', 'Guam', 'Guam'),
  ('GW', 'GNB', 151, 'Guinea-Bissau', 'Guinea-Bissau', 'GuineaBissau'),
  ('GY', 'GUY', 206, 'Guyana', 'Guyana', 'Guyana'),
  ('HK', 'HKG', 219, 'Hong Kong', 'Hong Kong', 'HongKong'),
  ('HM', 'HMD', 262, 'Heard Island and McDonald Islands', 'Heard Island and McDonald Islands', 'HM'),
  ('HN', 'HND', 196, 'Honduras', 'Honduras', 'Honduras'),
  ('HR', 'HRV', 183, 'Croatia', 'Croatia', 'Croatia'),
  ('HT', 'HTI', 43, 'Haiti', 'Haiti', 'Haiti'),
  ('HU', 'HUN', 291, 'Hungary', 'Hungary', 'Hungary'),
  ('ID', 'IDN', 27, 'Indonesia', 'Indonesia', 'Indonesia'),
  ('IE', 'IRL', 267, 'Ireland', 'Ireland', 'Ireland'),
  ('IL', 'ISR', 296, 'Israel', 'Israel', 'Israel'),
  ('IM', 'IMN', 292, 'Isle of Man', 'Isle of Man', 'IsleOfMan'),
  ('IN', 'IND', 45, 'India', 'India', 'India'),
  ('IO', 'IOT', 294, 'Chagos Archipelagio', 'Chagos Archipelagio', 'IO'),
  ('IQ', 'IRQ', 13, 'Iraq', 'Iraq', 'Iraq'),
  ('IR', 'IRN', 155, 'Iran (Islamic Republic of)', 'Iran (Islamic Republic of)', 'IR'),
  ('IS', 'ISL', 295, 'Iceland', 'Iceland', 'Iceland'),
  ('IT', 'ITA', 297, 'Italy', 'Italy', 'Italy'),
  ('JE', 'JEY', 298, 'Jersey', 'Jersey', 'Jersey'),
  ('JM', 'JAM', 132, 'Jamaica', 'Jamaica', 'Jamaica'),
  ('JO', 'JOR', 18, 'Jordan', 'Jordan', 'Jordan'),
  ('JP', 'JPN', 268, 'Japan', 'Japan', 'Japan'),
  ('KE', 'KEN', 5, 'Kenya', 'Kenya', 'Kenya'),
  ('KG', 'KGZ', 39, 'Kyrgyzstan', 'Kyrgyzstan', 'Kyrgyzstan'),
  ('KH', 'KHM', 26, 'Cambodia', 'Cambodia', 'Cambodia'),
  ('KI', 'KIR', 269, 'Kiribati', 'Kiribati', 'Kiribati'),
  ('KM', 'COM', 202, 'Comoros', 'Comoros', 'Comoros'),
  ('KN', 'KNA', 299, 'Saint Kitts and Nevis', 'Saint Kitts and Nevis', 'KN'),
  ('KP', 'PRK', 135, 'Democratic People''s Republic of Korea', 'Democratic People''s Republic of Korea', 'KP'),
  ('KW', 'KWT', 271, 'Kuwait', 'Kuwait', 'Kuwait'),
  ('KY', 'CYM', 248, 'Cayman Islands', 'Cayman Islands', 'CaymanIslands'),
  ('KZ', 'KAZ', 29, 'Kazakhstan', 'Kazakhstan', 'Kazakhstan'),
  ('LA', 'LAO', 123, 'Lao People''s Democratic Republic', 'Lao People''s Democratic Republic', 'LA'),
  ('LB', 'LBN', 9, 'Lebanon', 'Lebanon', 'Lebanon'),
  ('LC', 'LCA', 285, 'Saint Lucia', 'Saint Lucia', 'SaintLucia'),
  ('LI', 'LIE', 300, 'Liechtenstein', 'Liechtenstein', 'Liechtenstein'),
  ('LK', 'LKA', 49, 'Sri Lanka', 'Sri Lanka', 'SriLanka'),
  ('LR', 'LBR', 37, 'Liberia', 'Liberia', 'Liberia'),
  ('LS', 'LSO', 173, 'Lesotho', 'Lesotho', 'Lesotho'),
  ('LT', 'LTU', 272, 'Lithuania', 'Lithuania', 'Lithuania'),
  ('LU', 'LUX', 273, 'Luxembourg', 'Luxembourg', 'Luxembourg'),
  ('LV', 'LVA', 263, 'Latvia', 'Latvia', 'Latvia'),
  ('LY', 'LBY', 48, 'Libya', 'Libya', 'Libya'),
  ('MA', 'MAR', 197, 'Morocco', 'Morocco', 'Morocco'),
  ('MC', 'MCO', 274, 'Monaco', 'Monaco', 'Monaco'),
  ('MD', 'MDA', 170, 'Republic of Moldova', 'Republic of Moldova', 'MD'),
  ('ME', 'MNE', 180, 'Montenegro', 'Montenegro', 'Montenegro'),
  ('MF', 'MAF', 293, 'Saint Martin', 'Saint Martin', 'SaintMartin'),
  ('MG', 'MDG', 87, 'Madagascar', 'Madagascar', 'Madagascar'),
  ('MH', 'MHL', 275, 'Marshall Islands', 'Marshall Islands', 'MarshallIslands'),
  ('MI', 'MID', 316, 'Midway Islands', 'Midway Islands', 'MidwayIslands'),
  ('MK', 'MKD', 179, 'The former Yugoslav Republic of Macedonia', 'The former Yugoslav Republic of Macedonia', 'MK'),
  ('ML', 'MLI', 125, 'Mali', 'Mali', 'Mali'),
  ('MM', 'MMR', 8, 'Myanmar', 'Myanmar', 'Myanmar'),
  ('MN', 'MNG', 175, 'Mongolia', 'Mongolia', 'Mongolia'),
  ('MO', 'MAC', 301, 'Macao', 'Macao', 'Macao'),
  ('MP', 'MNP', 305, 'Northern Mariana Islands', 'Northern Mariana Islands', 'MP'),
  ('MQ', 'MTQ', 306, 'Martinique', 'Martinique', 'Martinique'),
  ('MR', 'MRT', 153, 'Mauritania', 'Mauritania', 'Mauritania'),
  ('MS', 'MSR', 276, 'Montserrat', 'Montserrat', 'Montserrat'),
  ('MT', 'MLT', 302, 'Malta', 'Malta', 'Malta'),
  ('MU', 'MUS', 277, 'Mauritius', 'Mauritius', 'Mauritius'),
  ('MV', 'MDV', 177, 'Maldives', 'Maldives', 'Maldives'),
  ('MW', 'MWI', 44, 'Malawi', 'Malawi', 'Malawi'),
  ('MX', 'MEX', 146, 'Mexico', 'Mexico', 'Mexico'),
  ('MY', 'MYS', 154, 'Malaysia', 'Malaysia', 'Malaysia'),
  ('MZ', 'MOZ', 52, 'Mozambique', 'Mozambique', 'Mozambique'),
  ('NA', 'NAM', 164, 'Namibia', 'Namibia', 'Namibia'),
  ('NC', 'NCL', 308, 'New Caledonia', 'New Caledonia', 'NewCaledonia'),
  ('NE', 'NER', 126, 'Niger', 'Niger', 'Niger'),
  ('NF', 'NFK', 309, 'Norfolk Island', 'Norfolk Island', 'NorfolkIsland'),
  ('NG', 'NGA', 23, 'Nigeria', 'Nigeria', 'Nigeria'),
  ('NI', 'NIC', 207, 'Nicaragua', 'Nicaragua', 'Nicaragua'),
  ('NL', 'NLD', 311, 'Netherlands', 'Netherlands', 'Netherlands'),
  ('NO', 'NOR', 266, 'Norway', 'Norway', 'Norway'),
  ('NP', 'NPL', 6, 'Nepal', 'Nepal', 'Nepal'),
  ('NR', 'NRU', 278, 'Naoero', 'Nauru', 'Nauru'),
  ('NU', 'NIU', 310, 'Niue', 'Niue', 'Niue'),
  ('NZ', 'NZL', 279, 'New Zealand', 'New Zealand', 'NewZealand'),
  ('OM', 'OMN', 280, 'Oman', 'Oman', 'Oman'),
  ('PA', 'PAN', 194, 'Panama', 'Panama', 'Panama'),
  ('PE', 'PER', 186, 'Peru', 'Peru', 'Peru'),
  ('PF', 'PYF', 289, 'French Polynesia', 'French Polynesia', 'FrenchPolynesia'),
  ('PG', 'PNG', 136, 'Papua New Guinea', 'Papua New Guinea', 'PapuaNewGuinea'),
  ('PH', 'PHL', 20, 'Philippines', 'Philippines', 'Philippines'),
  ('PK', 'PAK', 25, 'Pakistan', 'Pakistan', 'Pakistan'),
  ('PL', 'POL', 264, 'Poland', 'Poland', 'Poland'),
  ('PM', 'SPM', 327, 'Saint Pierre et Miquelon', 'Saint Pierre et Miquelon', 'PM'),
  ('PN', 'PCN', 286, 'Pitcairn', 'Pitcairn', 'Pitcairn'),
  ('PR', 'PRI', 265, 'Puerto Rico', 'Puerto Rico', 'PuertoRico'),
  ('PS', 'PSE', 21, 'Palestine', 'Palestine', 'Palestine'),
  ('PT', 'PRT', 288, 'Portugal', 'Portugal', 'Portugal'),
  ('PW', 'PLW', 287, 'Palau', 'Palau', 'Palau'),
  ('PY', 'PRY', 195, 'Paraguay', 'Paraguay', 'Paraguay'),
  ('QA', 'QAT', 290, 'Qatar', 'Qatar', 'Qatar'),
  ('RE', 'REU', 303, 'Réunion', 'Reunion', 'Reunion'),
  ('RO', 'ROU', 171, 'Romania', 'Romania', 'Romania'),
  ('RS', 'SRB', 168, 'Serbia', 'Serbia', 'Serbia'),
  ('RU', 'RUS', 304, 'Russian Federation', 'Russian Federation', 'RU'),
  ('RW', 'RWA', 32, 'Rwanda', 'Rwanda', 'Rwanda'),
  ('SA', 'SAU', 209, 'Saudi Arabia', 'Saudi Arabia', 'SaudiArabia'),
  ('SB', 'SLB', 284, 'Solomon Islands', 'Solomon Islands', 'SolomonIslands'),
  ('SC', 'SYC', 325, 'Seychelles', 'Seychelles', 'Seychelles'),
  ('SD', 'SDN', 12, 'Sudan', 'Sudan', 'Sudan'),
  ('SE', 'SWE', 323, 'Sweden', 'Sweden', 'Sweden'),
  ('SG', 'SGP', 312, 'Singapore', 'Singapore', 'Singapore'),
  ('SH', 'SHN', 282, 'Saint Helena', 'Saint Helena', 'SaintHelena'),
  ('SI', 'SVN', 322, 'Slovenia', 'Slovenia', 'Slovenia'),
  ('SJ', 'SJM', 283, 'Svalbard and Jan Mayen Islands', 'Svalbard and Jan Mayen Islands', 'SJ'),
  ('SK', 'SVK', 321, 'Slovakia', 'Slovakia', 'Slovakia'),
  ('SL', 'SLE', 7, 'Sierra Leone', 'Sierra Leone', 'SierraLeone'),
  ('SM', 'SMR', 328, 'San Marino', 'San Marino', 'SanMarino'),
  ('SN', 'SEN', 124, 'Senegal', 'Senegal', 'Senegal'),
  ('SO', 'SOM', 30, 'Somalia', 'Somalia', 'Somalia'),
  ('SR', 'SUR', 320, 'Suriname', 'Suriname', 'Suriname'),
  ('SS', 'SSD', 4, 'South Sudan', 'South Sudan', 'SouthSudan'),
  ('ST', 'STP', 161, 'Sao Tome and Principe', 'Sao Tome and Principe', 'ST'),
  ('SV', 'SLV', 184, 'El Salvador', 'El Salvador', 'ElSalvador'),
  ('SX', 'SXM', 324, 'Sint Maarten', 'Sint Maarten', 'SintMaarten'),
  ('SY', 'SYR', 11, 'Syrian Arab Republic', 'Syrian Arab Republic', 'SY'),
  ('SZ', 'SWZ', 165, 'Eswatini', 'Eswatini', 'Eswatini'),
  ('TC', 'TCA', 326, 'Turks and Caicos Islands', 'Turks and Caicos Islands', 'TC'),
  ('TD', 'TCD', 131, 'Chad', 'Chad', 'Chad'),
  ('TF', 'ATF', 227, 'French Southern Territories', 'French Southern Territories', 'TF'),
  ('TG', 'TGO', 150, 'Togo', 'Togo', 'Togo'),
  ('TH', 'THA', 137, 'Thailand', 'Thailand', 'Thailand'),
  ('TJ', 'TJK', 169, 'Tajikistan', 'Tajikistan', 'Tajikistan'),
  ('TK', 'TKL', 313, 'Tokelau', 'Tokelau', 'Tokelau'),
  ('TL', 'TLS', 210, 'Timor-Leste', 'Timor-Leste', 'TimorLeste'),
  ('TM', 'TKM', 181, 'Turkmenistan', 'Turkmenistan', 'Turkmenistan'),
  ('TN', 'TUN', 128, 'Tunisia', 'Tunisia', 'Tunisia'),
  ('TO', 'TON', 314, 'Tonga', 'Tonga', 'Tonga'),
  ('TR', 'TUR', 15, 'Türkiye', 'Turkey', 'Turkey'),
  ('TT', 'TTO', 329, 'Trinidad and Tobago', 'Trinidad and Tobago', 'TT'),
  ('TV', 'TUV', 330, 'Tuvalu', 'Tuvalu', 'Tuvalu'),
  ('TW', 'TWN', 315, 'Taiwan (Province of China)', 'Taiwan', 'Taiwan'),
  ('TZ', 'TZA', 88, 'United Republic of Tanzania', 'United Republic of Tanzania', 'TZ'),
  ('UA', 'UKR', 139, 'Ukraine', 'Ukraine', 'Ukraine'),
  ('UG', 'UGA', 55, 'Uganda', 'Uganda', 'Uganda'),
  ('US', 'USA', 317, 'United States of America', 'United States of America', 'US'),
  ('UY', 'URY', 211, 'Uruguay', 'Uruguay', 'Uruguay'),
  ('UZ', 'UZB', 174, 'Uzbekistan', 'Uzbekistan', 'Uzbekistan'),
  ('VA', 'VAT', 318, 'Holy See', 'Holy See', 'HolySee'),
  ('VC', 'VCT', 331, 'Saint Vincent and the Grenadines', 'Saint Vincent and the Grenadines', 'VC'),
  ('VE', 'VEN', 212, 'Venezuela', 'Venezuela', 'Venezuela'),
  ('VG', 'VGB', 332, 'British Virgin Islands', 'British Virgin Islands', 'VG'),
  ('VI', 'VIR', 333, 'United States Virgin Islands', 'United States Virgin Islands', 'VI'),
  ('VN', 'VNM', 138, 'Viet Nam', 'Viet Nam', 'VietNam'),
  ('VU', 'VUT', 319, 'Vanuatu', 'Vanuatu', 'Vanuatu'),
  ('WF', 'WLF', 334, 'Wallis and Futuna', 'Wallis and Futuna', 'WallisAndFutuna'),
  ('WS', 'WSM', 335, 'Samoa', 'Samoa', 'Samoa'),
  ('XK', 'XKX', 163, 'Kosovo', 'Kosovo', 'Kosovo'),
  ('YE', 'YEM', 22, 'Yemen', 'Yemen', 'Yemen'),
  ('YT', 'MYT', 307, 'Mayotte', 'Mayotte', 'Mayotte'),
  ('ZA', 'ZAF', 31, 'South Africa', 'South Africa', 'SouthAfrica'),
  ('ZM', 'ZMB', 47, 'Zambia', 'Zambia', 'Zambia'),
  ('ZW', 'ZWE', 86, 'Zimbabwe', 'Zimbabwe', 'Zimbabwe');

-- What exists before the change
SELECT
  (SELECT count(*) FROM picker_country) AS picker_countries,
  (SELECT count(*) FROM picker_country p WHERE EXISTS (SELECT 1 FROM country c WHERE c.code = p.code)) AS with_country_row,
  (SELECT count(*) FROM picker_country p WHERE EXISTS (SELECT 1 FROM dailycheckapp_country d WHERE d.code = p.code)) AS whitelisted;

-- 1. Country rows
INSERT INTO country (id, name, code)
SELECT p.maps_id, p.name, p.code
FROM picker_country p
WHERE NOT EXISTS (SELECT 1 FROM country c WHERE c.code = p.code)
  AND NOT EXISTS (SELECT 1 FROM country c WHERE c.id = p.maps_id);

-- Move each table's id counter past its highest id. The country rows above
-- use Giga Maps ids, and on staging some counters had fallen behind rows
-- added by hand, so new rows would reuse an existing id. Counters only move up.
DO $$
DECLARE
  t text;
  seq text;
  v bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['country', 'dailycheckapp_country', 'school'] LOOP
    -- The sequence the id column's default draws from (not always "owned" by it)
    SELECT substring(column_default FROM 'nextval\(''([^'']+)''')
      INTO seq
      FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = t AND column_name = 'id';
    seq := coalesce(seq, pg_get_serial_sequence(t, 'id'));
    IF seq IS NULL THEN
      RAISE EXCEPTION 'Could not find the id counter of table %.', t;
    END IF;
    EXECUTE format(
      'SELECT setval(%L, GREATEST((SELECT coalesce(max(id), 1) FROM %I), (SELECT last_value FROM %s)))',
      seq, t, seq) INTO v;
    RAISE NOTICE 'Counter % for table % is now at %', seq, t, v;
  END LOOP;
END
$$;

-- 2. Whitelist
INSERT INTO dailycheckapp_country (code, name, created, country_id, code_iso3)
SELECT p.code, p.name, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'), p.maps_id::text, p.iso3
FROM picker_country p
WHERE NOT EXISTS (SELECT 1 FROM dailycheckapp_country d WHERE d.code = p.code);

-- 3. Test schools, only for countries with fewer than 5 test IDs.
--    A test ID is a live school whose external_id contains "test"
--    (k6 load-test schools are not counted).
INSERT INTO school (name, name_lower, external_id, giga_id_school, country_code, country_id, address, is_active)
SELECT
  p.label || ' test school ' || n,
  lower(p.label || ' test school ' || n),
  p.id_prefix || 'TestSchool' || n,
  -- a version-4 style UUID built from the country code and number
  substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-4' || substr(h, 14, 3) || '-8' || substr(h, 18, 3) || '-' || substr(h, 21, 12),
  p.code,
  c.id,
  p.label,
  true
FROM picker_country p
JOIN country c ON c.code = p.code
CROSS JOIN generate_series(1, 5) AS n
CROSS JOIN LATERAL (SELECT md5('giga-meter-staging-test-school:' || p.code || ':' || n) AS h) AS hash
WHERE (
    SELECT count(*) FROM school s
    WHERE s.country_code = p.code AND s.deleted IS NULL
      AND s.external_id ILIKE '%test%' AND s.external_id NOT ILIKE '%loadtest%'
  ) < 5
  AND NOT EXISTS (
    SELECT 1 FROM school s
    WHERE s.country_code = p.code
      AND lower(s.external_id) = lower(p.id_prefix || 'TestSchool' || n)
  );

-- What exists after the change
SELECT
  (SELECT count(*) FROM picker_country p WHERE EXISTS (SELECT 1 FROM country c WHERE c.code = p.code)) AS with_country_row,
  (SELECT count(*) FROM picker_country p WHERE EXISTS (SELECT 1 FROM dailycheckapp_country d WHERE d.code = p.code)) AS whitelisted,
  (SELECT count(*) FROM picker_country p WHERE (
     SELECT count(*) FROM school s
     WHERE s.country_code = p.code AND s.deleted IS NULL
       AND s.external_id ILIKE '%test%' AND s.external_id NOT ILIKE '%loadtest%') >= 5) AS with_5_test_ids;

-- Picker countries still missing something (should be none)
SELECT p.code, p.label,
  NOT EXISTS (SELECT 1 FROM country c WHERE c.code = p.code) AS no_country_row,
  (SELECT count(*) FROM school s
   WHERE s.country_code = p.code AND s.deleted IS NULL
     AND s.external_id ILIKE '%test%' AND s.external_id NOT ILIKE '%loadtest%') AS live_test_ids
FROM picker_country p
WHERE NOT EXISTS (SELECT 1 FROM country c WHERE c.code = p.code)
   OR (SELECT count(*) FROM school s
       WHERE s.country_code = p.code AND s.deleted IS NULL
         AND s.external_id ILIKE '%test%' AND s.external_id NOT ILIKE '%loadtest%') < 5
ORDER BY p.code;

ROLLBACK;  -- change to COMMIT to apply

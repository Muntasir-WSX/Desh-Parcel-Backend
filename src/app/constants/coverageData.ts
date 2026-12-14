export interface DivisionCoverage {
  division: string;
  hubs: number;
  deliveryTime: string;
  districts: readonly string[];
}

export const COVERAGE_DESTINATIONS = [
  {
    division: 'Dhaka Division',
    hubs: 12,
    deliveryTime: '24 Hours (Express)',
    districts: [
      'Dhaka', 'Gazipur', 'Narayanganj', 'Tangail', 'Faridpur',
      'Kishoreganj', 'Narsingdi', 'Manikganj', 'Munshiganj',
      'Rajbari', 'Shariatpur', 'Madaripur', 'Gopalganj',
    ],
  },
  {
    division: 'Chattogram Division',
    hubs: 10,
    deliveryTime: '24 - 48 Hours',
    districts: [
      'Chattogram', "Cox's Bazar", 'Noakhali', 'Cumilla',
      'Brahmanbaria', 'Chandpur', 'Feni', 'Lakshmipur',
      'Khagrachhari', 'Bandarban', 'Rangamati',
    ],
  },
  {
    division: 'Rajshahi Division',
    hubs: 12,
    deliveryTime: '48 Hours',
    districts: [
      'Rajshahi', 'Bogura', 'Pabna', 'Sirajganj',
      'Natore', 'Naogaon', 'Chapainawabganj', 'Joypurhat',
    ],
  },
  {
    division: 'Khulna Division',
    hubs: 10,
    deliveryTime: '48 - 72 Hours',
    districts: [
      'Khulna', 'Jashore', 'Satkhira', 'Kushtia', 'Jhenaidah',
      'Magura', 'Narail', 'Chuadanga', 'Meherpur', 'Bagerhat',
    ],
  },
  {
    division: 'Barishal Division',
    hubs: 6,
    deliveryTime: '48 - 72 Hours',
    districts: [
      'Barishal', 'Patuakhali', 'Bhola',
      'Pirojpur', 'Jhalokati', 'Barguna',
    ],
  },
  {
    division: 'Sylhet Division',
    hubs: 5,
    deliveryTime: '48 Hours',
    districts: ['Sylhet', 'Habiganj', 'Sunamganj', 'Moulvibazar'],
  },
  {
    division: 'Rangpur Division',
    hubs: 8,
    deliveryTime: '48 Hours',
    districts: [
      'Rangpur', 'Dinajpur', 'Gaibandha', 'Kurigram',
      'Lalmonirhat', 'Nilphamari', 'Panchagarh', 'Thakurgaon',
    ],
  },
  {
    division: 'Mymensingh Division',
    hubs: 4,
    deliveryTime: '48 Hours',
    districts: ['Mymensingh', 'Jamalpur', 'Netrokona', 'Sherpur'],
  },
] as const satisfies readonly DivisionCoverage[];

const DISTRICT_ALIASES: Readonly<Record<string, string>> = {
  razshahi: 'Rajshahi',
  chittagong: 'Chattogram',
  comilla: 'Cumilla',
  bogra: 'Bogura',
  jessore: 'Jashore',
  barisal: 'Barishal',
  coxsbazar: "Cox's Bazar",
};

export const ALL_DISTRICTS = COVERAGE_DESTINATIONS.flatMap(
  (coverage) => coverage.districts,
);

export const ITEM_RULES = {
  maxWeightKg: 50,
  includedWeightKg: 3,
  sameDistrictBaseFee: 80,
  interDistrictBaseFee: 120,
  extraPerKgFee: 20,
  prohibitedItems: [
    'Illegal drugs & narcotics',
    'Explosives, fireworks, flammable liquids/gases',
    'Firearms & weapons',
    'Live animals',
    'Unsealed cash or high-value bullion',
  ],
  packagingGuidelines: {
    perishable: 'Fruits, mangoes, and food must be packed in sturdy, ventilated crates or insulated boxes.',
    fragile: "Glassware and electronics require bubble wrap and 'Fragile' labeling.",
    general: 'Use a standard sealed carton or waterproof poly-bag.',
  },
} as const;

const prohibitedItemCategoryPatterns: readonly {
  label: string;
  pattern: RegExp;
}[] = [
  {
    label: 'Illegal drugs & narcotics',
    pattern: /\b(?:illegal\s+)?(?:drugs?|narcotics?|heroin|cocaine|methamphetamine|ganja|cannabis|marijuana|madok|nasha)\b|(?:মাদক|নেশাজাতীয়|গাঁজা|হেরোইন|কোকেন)/i,
  },
  {
    label: 'Explosives, fireworks, flammable liquids/gases',
    pattern: /\b(?:explosives?|fireworks?|firecrackers?|flammable|gasoline|petrol|kerosene|gunpowder|bombs?|gas\s+cylinders?|lpg|propane|butane|bissforok|atoshbaji|dahyo)\b|(?:বিস্ফোরক|আতশবাজি|দাহ্য|পেট্রোল|কেরোসিন|গ্যাস\s*সিলিন্ডার)/i,
  },
  {
    label: 'Firearms & weapons',
    pattern: /\b(?:firearms?|weapons?|guns?|pistols?|rifles?|ammunition|bullets?|daggers?|swords?|ostro|agneyastro|bondook)\b|(?:আগ্নেয়াস্ত্র|অস্ত্র|বন্দুক|পিস্তল|গুলি)/i,
  },
  {
    label: 'Live animals',
    pattern: /\blive\s+(?:animals?|birds?|fish|pets?|dogs?|cats?)\b|(?:জীবিত\s*(?:প্রাণী|পশু|পাখি|মাছ))/i,
  },
  {
    label: 'Unsealed cash or high-value bullion',
    pattern: /\b(?:unsealed\s+(?:cash|money)|high[-\s]?value\s+(?:(?:gold|silver)\s+)?bullion|(?:gold|silver)\s+bullion)\b|(?:খোলা\s*নগদ|সোনার\s*বার|রুপার\s*বার)/i,
  },
];

export function findProhibitedItemCategory(category: string): string | null {
  return prohibitedItemCategoryPatterns.find(({ pattern }) => pattern.test(category))
    ?.label ?? null;
}

export interface DistrictInfo {
  district: string;
  division: string;
  divisionHubCount: number;
  deliveryTime: string;
}

const normalizeDistrictName = (value: string): string =>
  value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

const normalizedAliases = new Map(
  Object.entries(DISTRICT_ALIASES).map(([alias, district]) => [
    normalizeDistrictName(alias),
    district,
  ]),
);

const normalizedDistricts = ALL_DISTRICTS.map((district) => ({
  district,
  normalized: normalizeDistrictName(district),
}));

const districtSearchNames = [
  ...normalizedDistricts,
  ...Object.entries(DISTRICT_ALIASES).map(([alias, district]) => ({
    district,
    normalized: normalizeDistrictName(alias),
  })),
];

export function resolveDistrictInfo(input: string): DistrictInfo | null {
  const normalizedInput = normalizeDistrictName(input);
  if (!normalizedInput) return null;

  const exactDistrict = normalizedAliases.get(normalizedInput)
    ?? normalizedDistricts.find(({ normalized }) => normalized === normalizedInput)?.district;

  const matchingDistricts = exactDistrict
    ? [exactDistrict]
    : districtSearchNames
      .filter(({ normalized }) =>
        ` ${normalizedInput} `.includes(` ${normalized} `),
      )
      .map(({ district }) => district);

  const uniqueMatches = [...new Set(matchingDistricts)];
  if (uniqueMatches.length !== 1) return null;

  const district = uniqueMatches[0];
  const division = COVERAGE_DESTINATIONS.find((coverage) =>
    coverage.districts.some((supportedDistrict) => supportedDistrict === district),
  );

  if (!division) return null;

  return {
    district,
    division: division.division,
    divisionHubCount: division.hubs,
    deliveryTime: division.deliveryTime,
  };
}

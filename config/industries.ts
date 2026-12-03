/**
 * Extensible, industry-agnostic configuration registry for Human Archive (YC W26).
 * Adding a new industry requires only adding an IndustryProfile entry here.
 */

export interface DecisionMakerHierarchy {
  independent: string[];
  regionalChain: string[];
  enterprise: string[];
}

export interface IndustryProfile {
  key: string;
  label: string;
  subcategories: string[];
  handsOnExamples: string[];
  handsOnPatterns: RegExp;
  rejectionPatterns: RegExp;
  rejectionReasons: string[];
  decisionMakerHierarchy: DecisionMakerHierarchy;
  defaultWorkersPerSite: number;
  privacyAndComplianceFlags: string[];
  outreachContextHint: string;
  buildQueries: (city: string, subIndustry?: string) => string[];
}

function cityHubHint(city: string): string {
  const lower = city.toLowerCase();
  if (lower.includes("delhi") || lower.includes("ncr")) return "Noida Gurgaon";
  if (lower.includes("hyderabad")) return "Secunderabad Madhapur";
  if (lower.includes("bengaluru") || lower.includes("bangalore")) return "Whitefield Peenya";
  if (lower.includes("mumbai")) return "Andheri Navi Mumbai";
  if (lower.includes("pune")) return "Pimpri Chinchwad";
  return city;
}

export const INDUSTRY_REGISTRY: Record<string, IndustryProfile> = {
  "Healthcare and Pharmacy": {
    key: "healthcare_pharmacy",
    label: "Healthcare and Pharmacy",
    subcategories: [
      "Dental Prosthetic & Crown Labs",
      "Optical Lens Grinding & Edging Labs",
      "NABL Pathology Sample-Prep Centres",
      "Compounding Pharmacy & IV Prep Units",
      "Orthotics & Prosthetics Fabrication Workshops",
    ],
    handsOnExamples: [
      "dental crown milling & porcelain layering",
      "optical lens centering, edging & rimless assembly",
      "non-patient pathology slide staining & sample centrifuging",
      "compounding ointment mixing & sterile blister sealing",
    ],
    handsOnPatterns:
      /\b(dental lab|prosthetic|optical|lens|edging|pathology|diagnostic|sample|compounding|orthotic|pharmacy|sterile|biomedical|autoclave|centrifuge|rehab)\b/i,
    rejectionPatterns: /\b(medical store|chemist counter|online pharmacy|telehealth|billing desk|insurance desk|medical tourism)\b/i,
    rejectionReasons: [
      "Retail chemist counter — dispensing only, no lab/prep bench",
      "Administrative or telehealth desk — no physical workflow",
    ],
    decisionMakerHierarchy: {
      independent: ["Lab Director", "Chief Technician", "Founder", "Proprietor"],
      regionalChain: ["Operations Head", "Lab Operations Manager", "Regional Director"],
      enterprise: ["VP Clinical Operations", "Quality & Compliance Head"],
    },
    defaultWorkersPerSite: 8,
    privacyAndComplianceFlags: [
      "PRIVACY GUARDRAIL: Do NOT record patient-identifiable data, faces, medical charts, or clinical consultations.",
      "CONSENT & SCOPING: Scope recording strictly to back-office lab benches, dental prosthetic milling, optical edging, or pharmacy compounding with explicit facility leadership sign-off.",
    ],
    outreachContextHint: "back-office lab bench, dental/optical fabrication, and non-patient sample prep workflows",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}dental prosthetic laboratory CAD CAM lab ${city}`,
        `${subPrefix}optical lens grinding edging workshop lab ${city}`,
        `${subPrefix}NABL pathology sample processing diagnostic lab ${hub} ${city}`,
        `${subPrefix}orthotics prosthetics fabrication workshop ${city}`,
        `${subPrefix}compounding pharmacy laboratory ${city}`,
        `${subPrefix}dental lab optical workshop site:indiamart.com ${city}`,
      ];
    },
  },

  "Repair and Servicing": {
    key: "repair_servicing",
    label: "Repair and Servicing",
    subcategories: [
      "Mobile & Motherboard Micro-Soldering",
      "Laptop & Refurbishment Labs",
      "Home Appliance & HVAC Servicing",
      "Two-Wheeler & EV Battery/Motor Workshops",
      "Industrial & Medical Equipment Repair",
    ],
    handsOnExamples: [
      "motherboard SMD micro-soldering under microscope",
      "OLED display glass separation & OCA lamination",
      "EV lithium battery pack spot-welding & motor rewinding",
      "appliance compressor brazing & drum bearing replacement",
    ],
    handsOnPatterns:
      /\b(repair|service|servicing|workshop|refurb|micro-?solder|motherboard|chip-?level|appliance|ev|two-?wheeler|garage|winding|calibration|lathe|overhaul|laminat)\b/i,
    rejectionPatterns: /\b(accessories|tempered glass|mobile cover|phone cover|showroom|retail store|warranty drop-?off|courier)\b/i,
    rejectionReasons: [
      "Pure retail counter — no repair bench",
      "Single-person kiosk (<3 workers)",
    ],
    decisionMakerHierarchy: {
      independent: ["Founder", "Owner", "Proprietor", "Master Technician"],
      regionalChain: ["Operations Head", "Service Head", "Regional Manager"],
      enterprise: ["Head of Service Delivery", "Operations Director"],
    },
    defaultWorkersPerSite: 7,
    privacyAndComplianceFlags: [
      "CUSTOMER DEVICE PRIVACY: Keep smartphone/laptop screens masked or angled away from unlocked customer personal data.",
    ],
    outreachContextHint: "bench diagnostics, component assembly, micro-soldering, and mechanical servicing",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}multi brand mobile laptop chip level repair workshop ${city}`,
        `${subPrefix}electronics refurbisher repair centre ${hub} ${city}`,
        `${subPrefix}home appliance AC washing machine repair workshop ${city}`,
        `${subPrefix}EV two wheeler motorcycle service workshop ${city}`,
        `${subPrefix}industrial equipment medical device repair servicing ${city}`,
        `${subPrefix}repair workshop servicing site:indiamart.com ${city}`,
      ];
    },
  },

  "Scientific Labs": {
    key: "scientific_labs",
    label: "Scientific Labs",
    subcategories: [
      "NABL Material & Metallurgy Testing",
      "Environmental Water & Soil Chemistry Labs",
      "Pharmaceutical QC & Analytical Labs",
      "Calibration & Metrology Laboratories",
      "Food Microbiology & QA Labs",
    ],
    handsOnExamples: [
      "pipetting, titration, and reagent sample preparation",
      "tensile/hardness material specimen mounting & testing",
      "HPLC / GC chromatography vial prep and instrument calibration",
      "agar plate inoculation and colony counting",
    ],
    handsOnPatterns:
      /\b(nabl|testing lab|laboratory|analytical|calibration|metrology|microbiology|chemistry|assay|metallurgy|soil|water testing|qc lab|wet lab)\b/i,
    rejectionPatterns: /\b(tuition|coaching|software testing|qa software|book publisher)\b/i,
    rejectionReasons: [
      "Software QA / non-physical testing office",
      "Academic coaching or consulting desk",
    ],
    decisionMakerHierarchy: {
      independent: ["Lab Director", "Technical Director", "Founder", "Principal Scientist"],
      regionalChain: ["Head of Lab Operations", "Quality Manager", "Operations Head"],
      enterprise: ["VP Analytical Operations", "Site Lab Head"],
    },
    defaultWorkersPerSite: 9,
    privacyAndComplianceFlags: [
      "CLIENT IP & BIOSAFETY: Exclude proprietary client sample labels and restrict filming to non-hazardous BSL-1 / calibration benches.",
    ],
    outreachContextHint: "precision instrument calibration, sample prep, and wet-bench laboratory workflows",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}NABL accredited material testing laboratory ${city}`,
        `${subPrefix}environmental water soil chemical testing lab ${city}`,
        `${subPrefix}pharmaceutical analytical QC laboratory ${hub} ${city}`,
        `${subPrefix}calibration metrology instrumentation lab ${city}`,
        `${subPrefix}food microbiology testing laboratory ${city}`,
        `${subPrefix}testing laboratory calibration site:indiamart.com ${city}`,
      ];
    },
  },

  "Deep Tech": {
    key: "deep_tech",
    label: "Deep Tech",
    subcategories: [
      "Drone Airframe & Avionics Assembly",
      "Robotics Hardware Prototyping",
      "PCB Assembly & Embedded Systems",
      "EV Battery Pack & Powertrain Labs",
      "Additive Manufacturing & 3D Printing Bureaus",
    ],
    handsOnExamples: [
      "carbon-fiber drone frame assembly and ESC harness soldering",
      "SMT / through-hole PCB rework and oscilloscope probing",
      "robotic actuator torque assembly and wire-harness crimping",
      "SLA/SLS 3D print post-processing and resin curing",
    ],
    handsOnPatterns:
      /\b(drone|uav|robotics|pcb|embedded|battery pack|prototyping|3d printing|additive|mechatronics|hardware|actuator|sensor|avionics|lidar)\b/i,
    rejectionPatterns: /\b(saas|digital marketing|web agency|staffing|consulting|it services)\b/i,
    rejectionReasons: [
      "Pure software / IT agency — no physical hardware bench",
      "Desk-only engineering office without assembly lab",
    ],
    decisionMakerHierarchy: {
      independent: ["Co-Founder", "Founder", "CTO", "Head of Hardware"],
      regionalChain: ["VP Hardware", "Manufacturing Lead", "Operations Head"],
      enterprise: ["Plant R&D Director", "Hardware Engineering Manager"],
    },
    defaultWorkersPerSite: 10,
    privacyAndComplianceFlags: [
      "PROPRIETARY IP SAFE-ZONE: Allow hardware teams to mask unreleased PCBs/schematics or record standardized assembly & test stations.",
    ],
    outreachContextHint: "hardware prototyping, PCB assembly, robotics integration, and bench testing",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}drone manufacturing assembly workshop ${city}`,
        `${subPrefix}robotics hardware prototyping lab ${city}`,
        `${subPrefix}PCB assembly EMS electronics prototyping unit ${hub} ${city}`,
        `${subPrefix}EV battery pack assembly testing company ${city}`,
        `${subPrefix}3D printing additive manufacturing workshop ${city}`,
        `${subPrefix}embedded hardware PCB assembly site:indiamart.com ${city}`,
      ];
    },
  },

  "Industrial Manufacturing": {
    key: "industrial_manufacturing",
    label: "Industrial Manufacturing",
    subcategories: [
      "CNC Precision Machining & Tooling",
      "Sheet Metal Fabrication & Welding",
      "Electrical Control Panel Assembly",
      "Injection Molding & Die Maintenance",
      "Industrial Pump & Valve Assembly",
    ],
    handsOnExamples: [
      "CNC fixture clamping, vernier micrometer inspection & deburring",
      "electrical panel DIN-rail wiring, ferruling & lug crimping",
      "MIG/TIG welding, sheet-metal bending & grinding",
      "valve torque assembly and hydrostatic leak testing",
    ],
    handsOnPatterns:
      /\b(cnc|machining|fabrication|welding|sheet metal|control panel|switchgear|injection mold|tooling|pump|valve|lathe|milling|foundry|assembly)\b/i,
    rejectionPatterns: /\b(trading company|importer|broker|steel trader|hardware wholesaler|office furniture showroom)\b/i,
    rejectionReasons: [
      "Trading / wholesale distributor — no manufacturing shop floor",
      "Administrative sales office only",
    ],
    decisionMakerHierarchy: {
      independent: ["Managing Director", "Founder", "Proprietor", "Plant Owner"],
      regionalChain: ["Plant Head", "Operations Manager", "Production Head"],
      enterprise: ["VP Manufacturing", "Factory Manager"],
    },
    defaultWorkersPerSite: 14,
    privacyAndComplianceFlags: [
      "SHOP-FLOOR PPE & SAFETY: Crew uses lightweight cap mounts compatible with helmets/PPE and stays outside active crane/press zones.",
    ],
    outreachContextHint: "precision machining, control-panel wiring, fabrication, and assembly-floor workflows",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}CNC machining precision components workshop ${city}`,
        `${subPrefix}sheet metal fabrication welding unit ${hub} ${city}`,
        `${subPrefix}electrical control panel assembly manufacturing ${city}`,
        `${subPrefix}injection molding die tooling workshop ${city}`,
        `${subPrefix}industrial pump valve assembly factory ${city}`,
        `${subPrefix}CNC machining panel assembly site:indiamart.com ${city}`,
      ];
    },
  },

  "Construction and Hardware": {
    key: "construction_hardware",
    label: "Construction and Hardware",
    subcategories: [
      "Modular Carpentry & Millwork Workshops",
      "Aluminium & UPVC Window Fabrication",
      "MEP / HVAC Contracting Workshops",
      "Structural Steel Fabrication Yards",
      "Stone, Marble & Tile CNC Fabrication",
    ],
    handsOnExamples: [
      "cabinet edge-banding, hinge boring & modular joinery assembly",
      "UPVC/aluminium profile cutting, corner crimping & glazing",
      "HVAC duct sheet-metal folding and copper manifold brazing",
      "granite/quartz edge profiling and sink cutout polishing",
    ],
    handsOnPatterns:
      /\b(carpentry|millwork|modular|joinery|aluminium|upvc|fabrication|mep|hvac|ducting|structural steel|stone cutting|granite|glazing|fitout)\b/i,
    rejectionPatterns: /\b(real estate broker|property dealer|architects office|hardware retail shop|sanitaryware showroom)\b/i,
    rejectionReasons: [
      "Retail hardware / sanitaryware showroom — no fabrication yard",
      "Real estate brokerage or design-only desk office",
    ],
    decisionMakerHierarchy: {
      independent: ["Founder", "Managing Partner", "Proprietor", "Workshop Head"],
      regionalChain: ["Operations Head", "Project Director", "Factory Manager"],
      enterprise: ["VP Execution", "MEP Operations Head"],
    },
    defaultWorkersPerSite: 12,
    privacyAndComplianceFlags: [
      "SITE SAFETY & ACCESS: Prefer fixed fabrication workshops/yards over active high-rise construction zones.",
    ],
    outreachContextHint: "modular joinery, aluminium/UPVC fabrication, and MEP workshop assembly",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}modular kitchen carpentry millwork workshop ${city}`,
        `${subPrefix}aluminium UPVC window glass fabrication unit ${city}`,
        `${subPrefix}MEP HVAC electrical contracting workshop ${hub} ${city}`,
        `${subPrefix}steel structural fabrication contractor yard ${city}`,
        `${subPrefix}marble granite stone cutting fabrication unit ${city}`,
        `${subPrefix}aluminium fabrication modular workshop site:indiamart.com ${city}`,
      ];
    },
  },

  "Energy and Utilities": {
    key: "energy_utilities",
    label: "Energy and Utilities",
    subcategories: [
      "Solar EPC & Inverter Servicing",
      "Transformer Winding & Repair Yards",
      "DG Set Mechanical Overhaul & Maintenance",
      "EV Charger Assembly & Field Service",
      "Switchgear & Relay Testing Labs",
    ],
    handsOnExamples: [
      "transformer copper coil winding, core stacking & oil testing",
      "solar inverter IGBT board repair & MC4 harness crimping",
      "diesel generator alternator overhaul & fuel-injector calibration",
      "EV DC fast-charger cabinet wiring & load-bank testing",
    ],
    handsOnPatterns:
      /\b(solar|inverter|transformer|winding|dg set|generator|ev charg|switchgear|relay|substation|ups|battery|power|electrical panel)\b/i,
    rejectionPatterns: /\b(electricity bill|power trading|energy consultancy|solar lead gen|broker)\b/i,
    rejectionReasons: [
      "Energy advisory / lead-gen desk — no technical service yard",
      "Sales office without workshop/field technicians",
    ],
    decisionMakerHierarchy: {
      independent: ["Managing Director", "Founder", "Proprietor", "Chief Engineer"],
      regionalChain: ["O&M Head", "Operations Director", "Service Manager"],
      enterprise: ["VP O&M", "Grid/Plant Service Head"],
    },
    defaultWorkersPerSite: 10,
    privacyAndComplianceFlags: [
      "HIGH-VOLTAGE SAFETY: Record strictly at de-energized bench/assembly stations or approved safe distances.",
    ],
    outreachContextHint: "inverter/transformer servicing, panel wiring, and energy-hardware assembly",
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}solar EPC rooftop installation servicing company ${city}`,
        `${subPrefix}solar inverter battery repair workshop ${city}`,
        `${subPrefix}transformer winding repair electrical servicing ${hub} ${city}`,
        `${subPrefix}diesel generator DG set repair maintenance ${city}`,
        `${subPrefix}EV charging station installation maintenance company ${city}`,
        `${subPrefix}transformer repair switchgear servicing site:indiamart.com ${city}`,
      ];
    },
  },
};

export function getIndustryProfile(industry: string): IndustryProfile {
  const exact = INDUSTRY_REGISTRY[industry];
  if (exact) return exact;

  const lower = industry.trim().toLowerCase();
  for (const profile of Object.values(INDUSTRY_REGISTRY)) {
    if (profile.label.toLowerCase() === lower || profile.key === lower) return profile;
  }
  if (lower.includes("health") || lower.includes("pharma")) {
    return INDUSTRY_REGISTRY["Healthcare and Pharmacy"];
  }
  if (lower.includes("repair and servicing") || lower === "repair") {
    return INDUSTRY_REGISTRY["Repair and Servicing"];
  }
  if (lower.includes("scientific lab")) {
    return INDUSTRY_REGISTRY["Scientific Labs"];
  }
  if (lower.includes("deep tech")) {
    return INDUSTRY_REGISTRY["Deep Tech"];
  }
  if (lower.includes("industrial manufacturing")) {
    return INDUSTRY_REGISTRY["Industrial Manufacturing"];
  }
  if (lower.includes("construction and hardware")) {
    return INDUSTRY_REGISTRY["Construction and Hardware"];
  }
  if (lower.includes("energy and utilities")) {
    return INDUSTRY_REGISTRY["Energy and Utilities"];
  }

  // Dynamic custom industry profile
  const clean = industry.trim() || "Technical Workshop";
  return {
    key: clean.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    label: clean,
    subcategories: [`${clean} Workshops`, `${clean} Field & Bench Teams`, `${clean} Assembly & Testing`],
    handsOnExamples: [
      `physical ${clean.toLowerCase()} bench assembly & calibration`,
      `hands-on tool diagnostics and component servicing`,
      `equipment inspection, adjustment & packaging`,
    ],
    handsOnPatterns: /\b(workshop|service|servicing|repair|lab|manufacturing|assembly|fabrication|technician|testing|plant|unit)\b/i,
    rejectionPatterns: /\b(software|saas|digital marketing|consulting|broker|retail showroom)\b/i,
    rejectionReasons: [
      "Desk-only consulting / software office — no hands-on work",
      "Pure retail counter without technical operations",
    ],
    decisionMakerHierarchy: {
      independent: ["Founder", "Owner", "Managing Director", "Proprietor"],
      regionalChain: ["Operations Head", "Branch Manager", "Workshop Manager"],
      enterprise: ["Facility Manager", "Head of Operations"],
    },
    defaultWorkersPerSite: 8,
    privacyAndComplianceFlags: [
      "WORKSITE CONSENT: Confirm floor supervisor approval and exclude restricted/sensitive zones prior to recording.",
    ],
    outreachContextHint: `hands-on ${clean.toLowerCase()} bench and workshop operations`,
    buildQueries: (city, sub) => {
      const hub = cityHubHint(city);
      const subPrefix = sub?.trim() ? `${sub.trim()} ` : "";
      return [
        `${subPrefix}${clean} workshop service centre ${city}`,
        `${subPrefix}${clean} technician operations facility ${hub} ${city}`,
        `${subPrefix}${clean} manufacturing assembly testing unit ${city}`,
        `multi branch ${subPrefix}${clean} company ${city}`,
        `${subPrefix}${clean} contractor lab ${city}`,
        `${subPrefix}${clean} site:indiamart.com ${city}`,
      ];
    },
  };
}

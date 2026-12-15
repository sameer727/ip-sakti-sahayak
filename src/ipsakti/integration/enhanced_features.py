"""Enhanced features for IP-SAKTI Sahayak (SIH-26045).

Provides domain-grounded services for:
1. GIS / Remote Sensing: Ayurveda Geographical Indications & Geo-Origin Tracker (BDA §10(4)(d)).
2. Interactive Knowledge Graph: Formulation -> Regimes -> Case Law -> International Treaties.
3. Statutory Forms & Registry Navigator: IP India, NBA, FSSAI FoSCoS, WIPO forms & fee calculator.
4. Human IP Facilitator Escalation Desk: Direct escalation to Ministry of Ayush / AIIA-ICAINE.
5. DPDP Act 2023 & MeitY AI Advisory Compliance: Tamper-evident audit logging.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import os
import re
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------------------
# 1. GIS & Remote Sensing Data
# ---------------------------------------------------------------------------

AYURVEDIC_GIS = [
    {
        "id": "GI-NAG-ASH",
        "name": "Nagauri Ashwagandha",
        "botanical_name": "Withania somnifera",
        "sanskrit_name": "Ashwagandha / Varahakarni",
        "state": "Rajasthan",
        "region": "Nagaur District",
        "coordinates": [27.1983, 73.7423],
        "gi_status": "Registered (2026 Tag)",
        "gi_class": "Class 31 (Agricultural / Medicinal Plant)",
        "classical_indications": "Rasayana, Balya, Vata-Kapha hara, Medhya, adaptogen",
        "sbb_jurisdiction": "Rajasthan State Biodiversity Board, Jaipur",
        "sbb_portal": "https://environment.rajasthan.gov.in/sbb",
        "remote_sensing": {
            "agro_climatic_zone": "Western Dry Zone / Semi-Arid",
            "altitude_meters": "280 - 320 m",
            "soil_type": "Well-drained sandy loam, calcareous subsoil (pH 7.5 - 8.5)",
            "annual_rainfall_mm": "350 - 450 mm",
            "active_chemical_markers": "Withaferin A (0.28%), Withanolide A, high total withanolide profile",
        },
        "bda_disclosure_note": "Filing patents using Nagauri Ashwagandha requires disclosure of origin (Nagaur, Rajasthan) under Patents Act §10(4)(d). AYUSH practitioners cultivating this for personal classical use are exempt under BDA 2023 Amendment §7.",
    },
    {
        "id": "GI-NAV-RIC",
        "name": "Navara Rice",
        "botanical_name": "Oryza sativa (medicinal ecotype)",
        "sanskrit_name": "Shashtikashali",
        "state": "Kerala",
        "region": "Palakkad & Malappuram Districts",
        "coordinates": [10.7867, 76.6548],
        "gi_status": "Registered (GI Certificate No. 89)",
        "gi_class": "Class 30 (Agricultural)",
        "classical_indications": "Shashtika Shali Pinda Sweda (Navarakizhi) in neuromuscular disorders, Brimhana, Tridosha shamaka",
        "sbb_jurisdiction": "Kerala State Biodiversity Board, Thiruvananthapuram",
        "sbb_portal": "https://keralabiodiversity.org",
        "remote_sensing": {
            "agro_climatic_zone": "Humid Western Coastal Plains",
            "altitude_meters": "30 - 120 m",
            "soil_type": "Acidic laterite / alluvial loam with high organic matter",
            "annual_rainfall_mm": "2200 - 3000 mm",
            "active_chemical_markers": "High amylose, gamma-oryzanol, polyphenols, iron, zinc",
        },
        "bda_disclosure_note": "Traditional landrace protected by local farmer communities. Commercial formulations must secure Mutually Agreed Terms (MAT) with the Kerala SBB.",
    },
    {
        "id": "GI-LAK-TUR",
        "name": "Lakadong Turmeric",
        "botanical_name": "Curcuma longa",
        "sanskrit_name": "Haridra / Kanchani",
        "state": "Meghalaya",
        "region": "West Jaintia Hills",
        "coordinates": [25.4500, 92.2000],
        "gi_status": "Registered GI",
        "gi_class": "Class 30 (Spices / Medicinal)",
        "classical_indications": "Varnya, Lekhaniya, Kushthaghna, anti-inflammatory, wound healing",
        "sbb_jurisdiction": "Meghalaya State Biodiversity Board, Shillong",
        "sbb_portal": "https://megsbb.nic.in",
        "remote_sensing": {
            "agro_climatic_zone": "Sub-tropical Hill Zone",
            "altitude_meters": "600 - 900 m",
            "soil_type": "Red lateritic to sandy loam, rich in organic carbon",
            "annual_rainfall_mm": "3000 - 4500 mm",
            "active_chemical_markers": "World-highest Curcumin content (7.0% - 9.2%)",
        },
        "bda_disclosure_note": "Crucial prior art benchmark. Patenting extracted curcumin from Lakadong must overcome §3(p) TK bar and satisfy BDA ABS.",
    },
    {
        "id": "GI-KAS-SAF",
        "name": "Kashmir Saffron",
        "botanical_name": "Crocus sativus",
        "sanskrit_name": "Kumkuma / Keshara",
        "state": "Jammu & Kashmir",
        "region": "Pampore, Srinagar, Budgam & Kishtwar",
        "coordinates": [34.0180, 74.9300],
        "gi_status": "Registered (GI Certificate No. 635)",
        "gi_class": "Class 30 (Agricultural / Medicinal)",
        "classical_indications": "Tridoshaghna, Varnya, Rasayana, Kantida, Kumkumadi Taila key ingredient",
        "sbb_jurisdiction": "J&K Biodiversity Council, Srinagar / Jammu",
        "sbb_portal": "https://jksbb.jk.gov.in",
        "remote_sensing": {
            "agro_climatic_zone": "Temperate Alpine / Karewa Highlands",
            "altitude_meters": "1580 - 1800 m",
            "soil_type": "Karewa lacustrine deposits (fine silty clay loam)",
            "annual_rainfall_mm": "650 - 800 mm (with snowfall)",
            "active_chemical_markers": "Crocin (colour strength > 220), Safranal (aroma), Picrocrocin (bitterness)",
        },
        "bda_disclosure_note": "Origin verification required under §10(4)(d); protected against Iranian saffron adulteration via GI and satellite crop monitoring.",
    },
    {
        "id": "GI-ALL-CAR",
        "name": "Alleppey Green Cardamom",
        "botanical_name": "Elettaria cardamomum",
        "sanskrit_name": "Sukshma Ela",
        "state": "Kerala",
        "region": "Cardamom Hills / Idukki & Alleppey",
        "coordinates": [9.8500, 76.9700],
        "gi_status": "Registered GI",
        "gi_class": "Class 30 (Agricultural)",
        "classical_indications": "Deepana, Pachana, Shvasahara, Kasahara, Mukhashodhaka",
        "sbb_jurisdiction": "Kerala State Biodiversity Board",
        "sbb_portal": "https://keralabiodiversity.org",
        "remote_sensing": {
            "agro_climatic_zone": "Western Ghats Montane Moist Evergreen",
            "altitude_meters": "800 - 1300 m",
            "soil_type": "Forest loam rich in humus, acidic (pH 5.0 - 6.0)",
            "annual_rainfall_mm": "2500 - 3500 mm",
            "active_chemical_markers": "1,8-cineole (30-40%), alpha-terpinyl acetate (35-45%)",
        },
        "bda_disclosure_note": "Cardamom used in classical formulations like Eladi Vati; access for commercial extract manufacturing requires SBB prior intimation.",
    },
    {
        "id": "GI-COO-CAR",
        "name": "Coorg Green Cardamom",
        "botanical_name": "Elettaria cardamomum",
        "sanskrit_name": "Sukshma Ela (Coorg Ecotype)",
        "state": "Karnataka",
        "region": "Kodagu (Coorg) District",
        "coordinates": [12.3375, 75.8069],
        "gi_status": "Registered GI",
        "gi_class": "Class 30 (Spices / Medicinal)",
        "classical_indications": "Cardio-protective, digestive stimulant, aromatic adjuvant in AYUSH medicines",
        "sbb_jurisdiction": "Karnataka Biodiversity Board, Bengaluru",
        "sbb_portal": "https://kbb.karnataka.gov.in",
        "remote_sensing": {
            "agro_climatic_zone": "Western Ghats Hilly Zone",
            "altitude_meters": "900 - 1400 m",
            "soil_type": "Red to dark brown loamy forest soil",
            "annual_rainfall_mm": "2800 - 3800 mm",
            "active_chemical_markers": "High terpene esters, distinct citrus-floral aromatic profile",
        },
        "bda_disclosure_note": "Governed by Karnataka Biodiversity Board; biological access must comply with Rule 14 of Biological Diversity Rules 2024.",
    },
    {
        "id": "GI-GAN-KEW",
        "name": "Ganjam Kewda Flower & Rooh",
        "botanical_name": "Pandanus fascicularis",
        "sanskrit_name": "Ketakipushpa",
        "state": "Odisha",
        "region": "Ganjam Coastal Belt (Chhatrapur, Rangeilunda)",
        "coordinates": [19.3800, 85.0500],
        "gi_status": "Registered GI",
        "gi_class": "Class 31 (Flowers) & Class 3 (Distillates)",
        "classical_indications": "Hridya, Medhya, Chakshushya, therapeutics for headache and earache",
        "sbb_jurisdiction": "Odisha Biodiversity Board, Bhubaneswar",
        "sbb_portal": "https://odishabiodiversityboard.in",
        "remote_sensing": {
            "agro_climatic_zone": "East Coast Maritime Zone",
            "altitude_meters": "5 - 35 m",
            "soil_type": "Coastal sandy and sandy loam with high groundwater table",
            "annual_rainfall_mm": "1200 - 1400 mm",
            "active_chemical_markers": "2-phenylethyl methyl ether (60-80%), terpinen-4-ol",
        },
        "bda_disclosure_note": "Traditional hydro-distillation method (Bhabhka system) is community TK; patenting derivative processes faces TKDL prior art.",
    },
]

STATE_BIODIVERSITY_BOARDS = {
    "Kerala": {
        "board": "Kerala State Biodiversity Board",
        "headquarters": "Thiruvananthapuram",
        "portal": "https://keralabiodiversity.org",
        "intimation_form": "Form I (Prior Intimation under Section 7)",
        "ayush_status": "Exempt for registered AYUSH practitioners and cultivated resources (2023 Amendment). Non-exempt commercial manufacturers must intimate.",
    },
    "Rajasthan": {
        "board": "Rajasthan State Biodiversity Board",
        "headquarters": "Jaipur",
        "portal": "https://environment.rajasthan.gov.in/sbb",
        "intimation_form": "Form I (Prior Intimation)",
        "ayush_status": "Prior intimation required for wild-sourced bio-resources. Cultivated Ashwagandha / Guggul exempt.",
    },
    "Karnataka": {
        "board": "Karnataka Biodiversity Board",
        "headquarters": "Bengaluru",
        "portal": "https://kbb.karnataka.gov.in",
        "intimation_form": "Form I (Online e-Filing)",
        "ayush_status": "Turnover-based benefit sharing (0.2% - 0.6%) applies to commercial manufacturing.",
    },
    "Meghalaya": {
        "board": "Meghalaya State Biodiversity Board",
        "headquarters": "Shillong",
        "portal": "https://megsbb.nic.in",
        "intimation_form": "Form I / BMC Consultation",
        "ayush_status": "Sixth Schedule tribal council rights apply alongside BMC concurrence.",
    },
    "Jammu & Kashmir": {
        "board": "J&K Biodiversity Council",
        "headquarters": "Srinagar / Jammu",
        "portal": "https://jksbb.jk.gov.in",
        "intimation_form": "Form I",
        "ayush_status": "Union Territory council oversees high-altitude alpine medicinal flora access.",
    },
    "Odisha": {
        "board": "Odisha Biodiversity Board",
        "headquarters": "Bhubaneswar",
        "portal": "https://odishabiodiversityboard.in",
        "intimation_form": "Form I",
        "ayush_status": "Covers Eastern Ghats and coastal medicinal plants.",
    },
}

# ---------------------------------------------------------------------------
# 2. Knowledge Graph Nodes and Edges
# ---------------------------------------------------------------------------

KNOWLEDGE_GRAPH = {
    "nodes": [
        {"id": "cls_classical", "label": "Classical Medicine", "type": "formulation", "desc": "From First Schedule authoritative texts; §3(p) patent bar; TKDL protected"},
        {"id": "cls_prop", "label": "Proprietary Medicine", "type": "formulation", "desc": "Known ingredients in novel ratio/form; safety data required; patentable only if synergistic advance shown"},
        {"id": "cls_phyto", "label": "Phytopharmaceutical", "type": "formulation", "desc": "Purified standardized fraction; CDSCO new drug pathway; clinical trial Phase I-III"},
        {"id": "cls_aahar", "label": "Ayurveda-Aahar", "type": "formulation", "desc": "Food Category 102; 91 pre-approved recipes (102.1); FSSAI central licence ₹7,500+GST"},
        {"id": "cls_cosmetic", "label": "Ayurvedic Cosmetic", "type": "formulation", "desc": "External application; D&C Cosmetic Rules; no therapeutic cure claims permitted"},
        {"id": "cls_newdrug", "label": "New Drug (AYUSH)", "type": "formulation", "desc": "Novel chemical entity / new indication; rigorous clinical trial; high patent potential"},
        
        {"id": "reg_patent", "label": "Patents Act, 1970 (2024 Rules)", "type": "regime", "desc": "Sections 3(p) TK bar, 3(d) efficacy, 3(e) mere admixture, 10(4)(d) bio-origin disclosure"},
        {"id": "reg_bda", "label": "Biological Diversity Act (2023 / 2024 Rules)", "type": "regime", "desc": "ABS compliance; decriminalised; AYUSH practitioner exemption; DSI inclusion; Form 1/3"},
        {"id": "reg_dc", "label": "Drugs & Cosmetics Act, 1940", "type": "regime", "desc": "Schedule A texts; Schedule T GMP; Rule 161 labelling; ASU licensing via State Licensing Authority"},
        {"id": "reg_fssai", "label": "FSSAI (Ayurveda Aahara) Regs 2022", "type": "regime", "desc": "Food Category 102; FoSCoS portal; no Schedule E-1 poisonous herbs or bhasmas allowed"},
        {"id": "reg_gi", "label": "GI of Goods Act, 1999", "type": "regime", "desc": "Goods linked to geographic origin; Navara Rice, Nagauri Ashwagandha, Lakadong Turmeric"},
        {"id": "reg_tm", "label": "Trade Marks Act, 1999", "type": "regime", "desc": "Form TM-A; AYUSH Standard Mark; descriptive Ayurveda names excluded unless distinct"},
        
        {"id": "treaty_gratk", "label": "WIPO GRATK Treaty (2024)", "type": "treaty", "desc": "Mandatory patent disclosure of genetic resources and associated TK origin worldwide"},
        {"id": "treaty_pct", "label": "Patent Cooperation Treaty (PCT)", "type": "treaty", "desc": "Single filing via RO/IN covering 150+ states; 30/31 months national phase entry"},
        {"id": "treaty_nagoya", "label": "Nagoya Protocol (CBD)", "type": "treaty", "desc": "Prior Informed Consent (PIC), Mutually Agreed Terms (MAT) & IRCC certificate"},
        {"id": "treaty_madrid", "label": "Madrid System (WIPO)", "type": "treaty", "desc": "Single international trademark filing (Form MM2) designating 130+ jurisdictions"},
        
        {"id": "case_zero", "label": "Zero Brand Zone v. Controller (Madras HC 2024)", "type": "caselaw", "desc": "Panchagavya lamp barred under §3(p) as aggregation of known properties of traditionally known components"},
        {"id": "case_shaafi", "label": "Shaafi Naturcure v. Controller (Delhi HC 2026)", "type": "caselaw", "desc": "Section 3(p) does not categorically bar every TK-adjacent invention if non-obvious advance is proven"},
        {"id": "case_divya", "label": "Divya Pharmacy v. SBB (Uttarakhand HC 2018)", "type": "caselaw", "desc": "Indian companies subject to ABS prior to 2023 Amendment exemptions"},
        {"id": "case_turmeric", "label": "Turmeric US Patent 5,401,504 (Revoked 1997)", "type": "caselaw", "desc": "CSIR challenge with 32 ancient Sanskrit & journal references; landmark biopiracy reversal"},
        
        {"id": "auth_tkdl", "label": "TKDL (CSIR - Ministry of Ayush)", "type": "authority", "desc": "400,000+ formulations; defensive prior art provided directly to global patent offices under NDA"},
        {"id": "auth_nba", "label": "National Biodiversity Authority (NBA)", "type": "authority", "desc": "Statutory body for ABS approval (Form 3 for IPR); absefiling.nbaindia.in"},
        {"id": "auth_cgpdtm", "label": "Office of CGPDTM (IP India)", "type": "authority", "desc": "Patent, Trademark, GI and Design Registry; AYUSH Patent Examination Guidelines 2025"},
        {"id": "auth_cdsco", "label": "CDSCO & SLA", "type": "authority", "desc": "Central & State drug authorities; ASU licensing, clinical trials, phytopharmaceutical evaluation"},
    ],
    "links": [
        {"source": "cls_classical", "target": "reg_patent", "label": "precluded under §3(p)"},
        {"source": "cls_classical", "target": "auth_tkdl", "label": "defended by"},
        {"source": "cls_classical", "target": "reg_dc", "label": "licensed under Schedule A"},
        {"source": "cls_prop", "target": "reg_dc", "label": "requires SLA safety data"},
        {"source": "cls_prop", "target": "reg_patent", "label": "requires synergistic proof"},
        {"source": "cls_phyto", "target": "auth_cdsco", "label": "evaluated as New Drug"},
        {"source": "cls_aahar", "target": "reg_fssai", "label": "Food Category 102 licence"},
        {"source": "cls_cosmetic", "target": "reg_dc", "label": "Cosmetic Rules compliance"},
        
        {"source": "reg_patent", "target": "case_zero", "label": "authoritative §3(p) ruling"},
        {"source": "reg_patent", "target": "case_shaafi", "label": "scope refinement 2026"},
        {"source": "reg_patent", "target": "treaty_gratk", "label": "aligned with global origin disclosure"},
        {"source": "reg_patent", "target": "treaty_pct", "label": "international patent filing route"},
        {"source": "reg_patent", "target": "auth_cgpdtm", "label": "administered by"},
        {"source": "reg_patent", "target": "reg_bda", "label": "mandates §10(4)(d) origin declaration"},
        
        {"source": "reg_bda", "target": "case_divya", "label": "historical ABS ruling"},
        {"source": "reg_bda", "target": "treaty_nagoya", "label": "Nagoya Protocol implementation"},
        {"source": "reg_bda", "target": "auth_nba", "label": "administered by"},
        
        {"source": "auth_tkdl", "target": "case_turmeric", "label": "catalysed by"},
        {"source": "auth_tkdl", "target": "treaty_gratk", "label": "complemented by"},
        {"source": "reg_gi", "target": "auth_cgpdtm", "label": "registered under"},
        {"source": "reg_tm", "target": "treaty_madrid", "label": "internationalized via MM2"},
    ],
}

# ---------------------------------------------------------------------------
# 3. Statutory Forms & Registries Navigator
# ---------------------------------------------------------------------------

STATUTORY_FORMS = [
    {
        "id": "FORM-PAT-01",
        "regime": "Patents",
        "code": "Form 1",
        "title": "Application for Grant of Patent",
        "admin_body": "Office of CGPDTM (IP India)",
        "portal_url": "https://ipindiaonline.gov.in/epatentfiling/goForLogin/doLogin",
        "fees": {
            "natural_person_startup": "₹1,600",
            "small_entity": "₹4,000",
            "others_large_entity": "₹8,000",
        },
        "numeric_fees": {
            "natural_person_startup": 1600,
            "small_entity": 4000,
            "others_large_entity": 8000,
        },
        "statutory_timeline": "Filing creates Priority Date; 12 months for complete specification if provisional filed.",
        "ayurveda_specific_requirements": [
            "Mandatory disclosure of biological resource geographical source under §10(4)(d).",
            "Must state whether biological material is sourced from India and declare NBA compliance status.",
            "Form 3 declaration regarding foreign applications filed.",
        ],
        "documents_checklist": [
            "Form 1 (Application for Grant of Patent) duly completed",
            "Form 2 (Provisional or Complete Specification with claims, abstract, and drawings)",
            "Form 3 (Statement and Undertaking regarding foreign patent applications)",
            "Form 5 (Declaration as to Inventorship)",
            "Form 28 with DPIIT Startup / MSME Udyam certificate (if claiming fee concession)",
            "Biological resource source & geographical origin declaration under Patents Act §10(4)(d)",
        ],
    },
    {
        "id": "FORM-PAT-18",
        "regime": "Patents",
        "code": "Form 18 / 18A",
        "title": "Request for Examination / Expedited Examination",
        "admin_body": "Office of CGPDTM (IP India)",
        "portal_url": "https://ipindiaonline.gov.in/epatentfiling/goForLogin/doLogin",
        "fees": {
            "natural_person_startup": "₹4,000 (Form 18) / ₹8,000 (Form 18A Expedited)",
            "small_entity": "₹10,000 / ₹25,000",
            "others_large_entity": "₹20,000 / ₹60,000",
        },
        "numeric_fees": {
            "natural_person_startup": 4000,
            "small_entity": 10000,
            "others_large_entity": 20000,
            "expedited_natural_person_startup": 8000,
            "expedited_small_entity": 25000,
            "expedited_others_large_entity": 60000,
        },
        "statutory_timeline": "Within 48 months from date of filing/priority. Expedited grant typically takes 12-18 months.",
        "ayurveda_specific_requirements": [
            "AYUSH startups and female applicants qualify for expedited examination under Form 18A (Patents Rules 2024).",
            "Triggers mandatory TKDL prior-art check by patent examiner.",
        ],
        "documents_checklist": [
            "Form 18 (Standard Request for Examination) or Form 18A (Expedited Examination)",
            "Form 9 (Request for Early Publication, if filing Form 18A prior to 18-month publication)",
            "DPIIT Startup / MSME certificate or female applicant identity proof (for Form 18A)",
            "Published Patent Application reference and TKDL prior-art differentiation note",
        ],
    },
    {
        "id": "FORM-GI-01",
        "regime": "Geographical Indications",
        "code": "Form GI-1",
        "title": "Application for Registration of a Geographical Indication",
        "admin_body": "Geographical Indications Registry, Chennai",
        "portal_url": "https://search.ipindia.gov.in/GIRPublicSearch",
        "fees": {
            "all_applicants": "₹5,000 per class",
        },
        "numeric_fees": {
            "natural_person_startup": 5000,
            "small_entity": 5000,
            "others_large_entity": 5000,
        },
        "statutory_timeline": "Registration valid for 10 years, indefinitely renewable upon payment of renewal fee (Form GI-3).",
        "ayurveda_specific_requirements": [
            "Goods only (agricultural produce, manufactured goods) — Ayurvedic healing services cannot be GI tagged.",
            "Must be filed by an association of persons/producers or organization representing interest of producers.",
            "Must demonstrate unique quality, reputation, or characteristics attributable to geographic origin (e.g. Navara Rice, Nagauri Ashwagandha).",
        ],
        "documents_checklist": [
            "Form GI-1 in triplicate with Statement of Case",
            "Historical, documentary, and scientific proof linking quality/reputation to geography",
            "Certified map of the geographical territory of production",
            "Producer association / cooperative registration certificate and list of producers",
            "Quality inspection and chemical marker verification mechanism",
        ],
    },
    {
        "id": "FORM-TM-A",
        "regime": "Trade Marks",
        "code": "Form TM-A",
        "title": "Application for Registration of Trademark",
        "admin_body": "Trade Marks Registry (IP India)",
        "portal_url": "https://ipindiaonline.gov.in/trademarkefiling/user/frmLoginNew.aspx",
        "fees": {
            "natural_person_startup": "₹4,500 per class (e-filing)",
            "small_entity": "₹4,500 per class",
            "others_large_entity": "₹9,000 per class",
        },
        "numeric_fees": {
            "natural_person_startup": 4500,
            "small_entity": 4500,
            "others_large_entity": 9000,
        },
        "statutory_timeline": "Registration valid for 10 years, indefinitely renewable every 10 years.",
        "ayurveda_specific_requirements": [
            "Class 5 for Ayurvedic medicines and pharmaceutical preparations; Class 3 for Ayurvedic cosmetics/oils; Class 29/30 for Ayurveda-Aahar.",
            "Generic/descriptive names (e.g., Triphala, Chyawanprash) cannot be monopolized without distinct brand prefix.",
            "Cannot claim cure or treatment on trademark packaging that violates Drugs & Magic Remedies Act 1954.",
        ],
        "documents_checklist": [
            "Form TM-A specifying Nice Class (Class 5 drugs, Class 3 cosmetics, Class 29/30 Aahar)",
            "High-resolution brand logo or wordmark representation",
            "User Affidavit with dated commercial invoices/labels (if claiming prior commercial use)",
            "MSME Udyam or DPIIT Startup certificate (for 50% statutory fee reduction)",
            "Form TM-48 (Power of Attorney) if filed through a Trademark Agent/Attorney",
        ],
    },
    {
        "id": "FORM-NBA-01",
        "regime": "Biological Diversity / ABS",
        "code": "Form I (NBA)",
        "title": "Application for Access to Biological Resources and Associated TK",
        "admin_body": "National Biodiversity Authority (NBA)",
        "portal_url": "https://absefiling.nbaindia.in",
        "fees": {
            "application_fee": "₹10,000",
        },
        "numeric_fees": {
            "natural_person_startup": 10000,
            "small_entity": 10000,
            "others_large_entity": 10000,
        },
        "statutory_timeline": "Decision within 90 - 180 days after State Biodiversity Board / BMC consultation.",
        "ayurveda_specific_requirements": [
            "Mandatory for foreign individuals, non-resident Indians (NRIs), and companies with foreign shareholding.",
            "Indian citizens accessing biological resources for commercial utilization intimate the State Biodiversity Board via Form I.",
            "Benefit sharing calculated per NBA regulations (0.2% - 0.6% on gross ex-factory turnover).",
        ],
        "documents_checklist": [
            "NBA Form I (for §3(2) foreign/NRI/foreign-controlled entities) or SBB Form I intimation",
            "Taxonomic identity (botanical name, plant parts, annual quantity, harvest district)",
            "Details of local Biodiversity Management Committee (BMC) and TK holders",
            "Draft Mutually Agreed Terms (MAT) and Prior Informed Consent (PIC) records",
            "Certificate of Incorporation and shareholding pattern declaration",
        ],
    },
    {
        "id": "FORM-NBA-03",
        "regime": "Biological Diversity / ABS",
        "code": "Form III (NBA)",
        "title": "Application for Seeking Approval for Applying for IPR",
        "admin_body": "National Biodiversity Authority (NBA)",
        "portal_url": "https://absefiling.nbaindia.in",
        "fees": {
            "application_fee": "₹500 for Indian entities; ₹10,000 for foreign entities",
        },
        "numeric_fees": {
            "natural_person_startup": 500,
            "small_entity": 500,
            "others_large_entity": 500,
            "foreign_entity": 10000,
        },
        "statutory_timeline": "Approval required before grant of patent (Indian entities must register before grant; foreign entities require prior approval).",
        "ayurveda_specific_requirements": [
            "Required whenever an Indian patent or international patent claims an invention based on Indian biological resources.",
            "NBA assesses whether invention is based on codified TK and verifies fair and equitable benefit sharing.",
        ],
        "documents_checklist": [
            "NBA Form III filed on the ABS e-Filing portal (absefiling.nbaindia.in)",
            "Copy of Indian patent application (Form 1 & Specification) or PCT international filing",
            "Geographical source and procurement proof for each Indian biological resource",
            "Declaration on whether associated Traditional Knowledge (TK) was utilized",
            "Copy of SBB/BMC consultation or Form I acknowledgement (where applicable)",
        ],
    },
    {
        "id": "FORM-FSSAI-102",
        "regime": "Ayurveda-Aahar / Food",
        "code": "FoSCoS KoB 102",
        "title": "FSSAI Central Licence — Ayurveda Aahara Manufacturer",
        "admin_body": "Food Safety and Standards Authority of India (FSSAI)",
        "portal_url": "https://foscos.fssai.gov.in",
        "fees": {
            "annual_licence_fee": "₹7,500 + 18% GST annually",
        },
        "numeric_fees": {
            "natural_person_startup": 7500,
            "small_entity": 7500,
            "others_large_entity": 7500,
        },
        "statutory_timeline": "30 - 60 days standard verification timeline on FoSCoS portal.",
        "ayurveda_specific_requirements": [
            "Effective since 1 September 2025 as a dedicated Kind of Business (KoB).",
            "Category 102.1: 91 pre-approved recipes (FSSAI Order 25 July 2025) enjoy expedited pathway.",
            "Category 102.2 - 102.4: Non-standardized recipes require prior FSSAI-HQ expert committee clearance.",
            "Strictly prohibits Schedule E-1 poisonous herbs, bhasmas, pishtis, and therapeutic disease claims.",
        ],
        "documents_checklist": [
            "FoSCoS Central Licence application under Kind of Business (KoB) 102",
            "Form IX (Nomination of Person) and entity incorporation / partnership deed",
            "Recipe mapping to Category 102.1 (91 pre-approved recipes) or 102.2–102.4 dossier",
            "Compliance declaration: zero Schedule E-1 poisonous herbs, bhasmas, or pishtis",
            "Food Safety Management System (FSMS) plan and NABL-accredited lab safety report",
            "Product label mock-up compliant with Ayurveda Aahara Regulations (no disease cure claims)",
        ],
    },
    {
        "id": "FORM-WIPO-PCT",
        "regime": "International Patents",
        "code": "WIPO ePCT",
        "title": "International Patent Application (PCT Route)",
        "admin_body": "WIPO & Receiving Office India (RO/IN)",
        "portal_url": "https://pct.wipo.int",
        "fees": {
            "transmittal_fee_roin": "₹3,200 (Individual/Startup) / ₹8,000 (Others)",
            "international_filing_fee": "1,330 CHF (90% reduction for Indian individuals)",
        },
        "numeric_fees": {
            "natural_person_startup": 3200,
            "small_entity": 8000,
            "others_large_entity": 8000,
            "international_filing_fee_chf": 0,
        },
        "fee_note": "Transmittal fee in INR at RO/IN; WIPO international filing fee of 1,330 CHF (90% reduction for eligible Indian natural persons) and ISA search fee apply separately.",
        "statutory_timeline": "National phase entry into 150+ member countries at 30 or 31 months from priority date.",
        "ayurveda_specific_requirements": [
            "International Search Report (ISR) checks global prior art including TKDL.",
            "Must comply with WIPO GRATK Treaty mandatory disclosure once in force.",
        ],
        "documents_checklist": [
            "PCT Request Form (PCT/RO/101) prepared via WIPO ePCT or RO/IN",
            "International specification (description, claims, abstract, and drawings)",
            "Certified priority document or WIPO DAS access code from Indian Form 1",
            "Designation of International Searching Authority (e.g. ISA/IN — Indian Patent Office)",
            "Genetic resource & TK origin disclosure (BDA §6 & WIPO GRATK Treaty alignment)",
        ],
    },
    {
        "id": "FORM-WIPO-MM2",
        "regime": "International Trademarks",
        "code": "Form MM2",
        "title": "Application for International Registration under Madrid Protocol",
        "admin_body": "WIPO & IP India as Office of Origin",
        "portal_url": "https://www.wipo.int/madrid/en",
        "fees": {
            "handling_fee_ipindia": "₹2,000",
            "basic_fee_wipo": "653 CHF (black & white) / 903 CHF (colour) + individual country fees",
        },
        "numeric_fees": {
            "natural_person_startup": 2000,
            "small_entity": 2000,
            "others_large_entity": 2000,
            "wipo_basic_fee_chf": 0,
        },
        "fee_note": "IP India handling fee ₹2,000; WIPO basic fee (653 CHF B&W / 903 CHF colour) and designated member country fees apply separately in CHF.",
        "statutory_timeline": "Single application designating 130+ countries; 10 years validity, centrally renewable.",
        "ayurveda_specific_requirements": [
            "Requires a basic application or registration in India (Form TM-A).",
            "Enables global brand protection for Ayurvedic exporter MSMEs.",
        ],
        "documents_checklist": [
            "Form MM2 submitted through IP India as Office of Origin",
            "Active basic Indian Trademark application or registration number (Form TM-A)",
            "List of designated Madrid Protocol member jurisdictions and Nice Classes",
            "Mark reproduction identical to the basic Indian trademark",
            "Form MM18 (Declaration of Intention to Use, required if designating USA)",
        ],
    },
]

FILING_BUNDLES: List[Dict[str, Any]] = [
    {
        "id": "BUNDLE-PAT-NBA",
        "name": "Ayurvedic Patent + NBA IPR Bundle",
        "description": "Indian patent application, standard/expedited examination, and mandatory NBA Section 6 IPR registration for bio-resource-based inventions.",
        "form_ids": ["FORM-PAT-01", "FORM-PAT-18", "FORM-NBA-03"],
        "recommended_for": "Startups, R&D institutions & phytopharmaceutical innovators filing in India",
    },
    {
        "id": "BUNDLE-AAHAR-LAUNCH",
        "name": "Ayurveda-Aahar Commercial Launch Bundle",
        "description": "FSSAI FoSCoS Kind of Business 102 Central Licence paired with Trademark registration (Class 29/30) for Ayurvedic food products.",
        "form_ids": ["FORM-FSSAI-102", "FORM-TM-A"],
        "recommended_for": "Ayurvedic food, functional beverage & nutraceutical brands",
    },
    {
        "id": "BUNDLE-GI-TM",
        "name": "GI + Trademark Brand Protection Bundle",
        "description": "Collective Geographical Indication registration for origin-linked botanical goods combined with individual brand Trademark protection.",
        "form_ids": ["FORM-GI-01", "FORM-TM-A"],
        "recommended_for": "Producer associations, farmer collectives (FPOs) & regional MSMEs",
    },
    {
        "id": "BUNDLE-INTL-EXPORT",
        "name": "International PCT + Madrid Export Bundle",
        "description": "Global IP export pathway covering Indian priority filing, PCT application, NBA IPR clearance, Indian basic TM, and Madrid Form MM2.",
        "form_ids": ["FORM-PAT-01", "FORM-WIPO-PCT", "FORM-NBA-03", "FORM-TM-A", "FORM-WIPO-MM2"],
        "recommended_for": "Ayurvedic exporters entering US, EU, Japan & ASEAN markets",
    },
]

# ---------------------------------------------------------------------------
# 4. Human IP Facilitator Escalation Desk
# ---------------------------------------------------------------------------

_MAX_MEMORY_RECORDS = 1000
_ESCALATION_TICKETS: Dict[str, Dict[str, Any]] = {}
_AUDIT_LOGS: List[Dict[str, Any]] = []

# ---------------------------------------------------------------------------
# Tamper-evident persistent audit storage (DPDP Act 2023 §6/§8 posture)
#
# Each record carries prev_hash + record_hash forming a hash chain: altering
# any persisted record breaks every hash after it, which
# verify_audit_integrity() detects. Records are appended to a JSONL file
# (default <repo>/.data/audit_log.jsonl; override with IPSAKTI_AUDIT_FILE,
# disable persistence with IPSAKTI_AUDIT_PERSIST=0) so the trail survives
# process restarts instead of living only in memory.
#
# Retention (DPDP storage-limitation principle): records older than
# IPSAKTI_AUDIT_RETENTION_DAYS (default 1096 ≈ 36 months) or beyond
# IPSAKTI_AUDIT_MAX_RECORDS (default 50,000) are pruned from the file after
# appends. Pruning the oldest records is legitimate chain evolution, not
# tampering, so verify_audit_integrity() anchors on the first record still
# present in the file and verifies every link from there.
# ---------------------------------------------------------------------------

_AUDIT_LOCK = threading.Lock()
_AUDIT_PREV_HASH = "0" * 64
_AUDIT_LOADED = False
_AUDIT_MEM_CAP = 1000
_AUDIT_GENESIS = "0" * 64


def _audit_env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, str(default)) or default)
    except ValueError:
        return default


def _audit_retention_days() -> int:
    return _audit_env_int("IPSAKTI_AUDIT_RETENTION_DAYS", 1096)


def _audit_max_records() -> int:
    return _audit_env_int("IPSAKTI_AUDIT_MAX_RECORDS", 50000)


def _audit_file_path() -> Optional[Path]:
    """Resolve the audit JSONL path, or None when persistence is disabled."""
    override = os.environ.get("IPSAKTI_AUDIT_FILE")
    if override:
        return Path(override)
    if os.environ.get("IPSAKTI_AUDIT_PERSIST", "1").strip().lower() in (
        "0", "false", "no", "off",
    ):
        return None
    # src/ipsakti/integration/enhanced_features.py → parents[3] = repo root.
    return Path(__file__).resolve().parents[3] / ".data" / "audit_log.jsonl"


def _audit_load_locked() -> None:
    """Load the persisted chain once so restarts continue the same hash chain."""
    global _AUDIT_LOADED, _AUDIT_PREV_HASH
    if _AUDIT_LOADED:
        return
    _AUDIT_LOADED = True
    path = _audit_file_path()
    if not path or not path.is_file():
        return
    try:
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    record = json.loads(line)
                except ValueError:
                    continue
                if isinstance(record, dict):
                    _AUDIT_LOGS.append(record)
        if _AUDIT_LOGS:
            del _AUDIT_LOGS[:-_AUDIT_MEM_CAP]
            last = _AUDIT_LOGS[-1]
            stored = last.get("record_hash")
            if isinstance(stored, str) and len(stored) == 64:
                _AUDIT_PREV_HASH = stored
    except OSError:
        pass


def _audit_hash(record: Dict[str, Any]) -> str:
    """SHA-256 over the record without its own record_hash field."""
    payload = {k: v for k, v in record.items() if k != "record_hash"}
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
    ).hexdigest()


def reset_audit_state_for_tests() -> None:
    """Drop the loaded flag and in-memory chain so a test can point the audit
    log at a different file via IPSAKTI_AUDIT_FILE. Not for production use."""
    global _AUDIT_LOADED, _AUDIT_PREV_HASH
    with _AUDIT_LOCK:
        _AUDIT_LOADED = False
        _AUDIT_PREV_HASH = _AUDIT_GENESIS
        _AUDIT_LOGS.clear()


def _audit_prune_locked(path: Path) -> None:
    """Enforce retention: drop records older than the retention window or
    beyond the max-records cap by rewriting the file without them. Called
    after each append; cheap no-op while the file is inside both limits."""
    try:
        if not path.is_file():
            return
        retention_days = _audit_retention_days()
        max_records = _audit_max_records()
        with open(path, "r", encoding="utf-8") as f:
            lines = [ln for ln in f.read().splitlines() if ln.strip()]
        if len(lines) <= max_records and retention_days <= 0:
            return
        cutoff = None
        if retention_days > 0:
            cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=retention_days)
        kept: List[str] = []
        for ln in lines:
            if cutoff is not None:
                try:
                    ts = datetime.datetime.fromisoformat(json.loads(ln).get("timestamp", ""))
                    if ts.tzinfo is None:
                        ts = ts.replace(tzinfo=datetime.timezone.utc)
                    if ts < cutoff:
                        continue
                except (ValueError, TypeError, AttributeError):
                    pass  # unparsable record: keep it rather than lose data
            kept.append(ln)
        # Storage cap: beyond the cap, keep the newest records.
        if len(kept) > max_records:
            kept = kept[-max_records:]
        if len(kept) == len(lines):
            return
        tmp = path.with_suffix(".jsonl.tmp")
        tmp.write_text("\n".join(kept) + ("\n" if kept else ""), encoding="utf-8")
        tmp.replace(path)
    except OSError:
        pass  # pruning is best-effort; never break the query that logged


def log_audit_event(event: Dict[str, Any]) -> None:
    """Record a hash-chained audit event (DPDP Act 2023 Section 6 & 8).

    Events must not carry raw personal data: callers pass metadata or a
    query_hash (see submit_escalation). The record is appended to memory
    (capped) and to the persistent JSONL chain when persistence is enabled;
    persistence failures never break the query that produced the event."""
    global _AUDIT_PREV_HASH
    with _AUDIT_LOCK:
        _audit_load_locked()
        event_record = {
            "id": f"AUD-{uuid.uuid4().hex[:8]}",
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "data_localisation": "Processed on Indian server (MeitY/DPDP compliant)",
            **event,
            "prev_hash": _AUDIT_PREV_HASH,
        }
        event_record["record_hash"] = _audit_hash(event_record)
        _AUDIT_PREV_HASH = event_record["record_hash"]
        _AUDIT_LOGS.append(event_record)
        if len(_AUDIT_LOGS) > _AUDIT_MEM_CAP:
            del _AUDIT_LOGS[:-_AUDIT_MEM_CAP]
        path = _audit_file_path()
        if path:
            try:
                path.parent.mkdir(parents=True, exist_ok=True)
                with open(path, "a", encoding="utf-8") as f:
                    f.write(json.dumps(event_record, ensure_ascii=False, default=str) + "\n")
                _audit_prune_locked(path)
            except OSError:
                pass


def get_audit_trail(limit: int = 50) -> List[Dict[str, Any]]:
    """Retrieve the most recent audit records (newest first)."""
    with _AUDIT_LOCK:
        return list(reversed(_AUDIT_LOGS[-limit:]))


def verify_audit_integrity() -> Dict[str, Any]:
    """Re-verify the persisted hash chain from the audit file.

    The anchor is the first record still present in the file: retention
    pruning legitimately removes the oldest records, so their prev_hash
    (pointing at now-absent ancestors) is not a tamper signal. From the
    anchor onward every link must hold: each record's record_hash must match
    its recomputed hash and its prev_hash must equal the previous record's
    record_hash. Returns {"ok", "checked", "file"[, "error"]}."""
    with _AUDIT_LOCK:
        path = _audit_file_path()
        if not path:
            return {"ok": True, "checked": 0, "file": None}
        prev: Optional[str] = None
        checked = 0
        try:
            if not path.is_file():
                # No persisted log yet — an empty trail is intact by definition.
                return {"ok": True, "checked": 0, "file": str(path)}
            with open(path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        record = json.loads(line)
                    except ValueError:
                        return {"ok": False, "checked": checked, "file": str(path)}
                    if prev is not None and (record.get("prev_hash") != prev
                                             or _audit_hash(record) != record.get("record_hash")):
                        return {"ok": False, "checked": checked, "file": str(path)}
                    if prev is None:
                        # First record: only its own hash must be self-consistent.
                        if _audit_hash(record) != record.get("record_hash"):
                            return {"ok": False, "checked": checked, "file": str(path)}
                    prev = record.get("record_hash")
                    checked += 1
        except OSError as exc:
            return {"ok": False, "checked": checked, "file": str(path), "error": str(exc)}
        return {"ok": True, "checked": checked, "file": str(path)}


def _clean_bounded_str(val: Any, max_len: int = 2000) -> str:
    if val is None:
        return ""
    return str(val).strip()[:max_len]


# Pragmatic email shape check: one @, no whitespace, dotted domain. Full
# RFC 5322 validation is out of scope — this only stops obviously malformed
# addresses from reaching the facilitator desk.
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def submit_escalation(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Process and log an escalation to the Ministry of Ayush / AIIA-ICAINE IP Facilitator Desk."""
    payload = payload or {}
    ticket_id = f"AIIA-IP-{datetime.datetime.now().year}-{uuid.uuid4().hex[:6].upper()}"
    timestamp = datetime.datetime.now(datetime.timezone.utc).isoformat()
    raw_citations = payload.get("citations")
    citations_count = len(raw_citations) if isinstance(raw_citations, list) else 0
    formulation_class = _clean_bounded_str(payload.get("formulation_class"), 100) or None

    raw_email = _clean_bounded_str(payload.get("user_email"), 254)
    if raw_email and not _EMAIL_RE.match(raw_email):
        # An obviously malformed address would strand the ticket: drop it and
        # say so, rather than silently contacting a dead channel.
        email_status = "invalid_email_ignored"
        raw_email = ""
    else:
        email_status = "provided" if raw_email else "missing"

    ticket = {
        "ticket_id": ticket_id,
        "status": "submitted",
        "submitted_at": timestamp,
        "query": _clean_bounded_str(payload.get("query"), 2000),
        "jurisdiction": _clean_bounded_str(payload.get("jurisdiction"), 100) or "India",
        "formulation_class": formulation_class,
        "user_name": _clean_bounded_str(payload.get("user_name"), 200),
        "user_email": raw_email,
        "email_status": email_status,
        "user_phone": _clean_bounded_str(payload.get("user_phone"), 40),
        "user_organization": _clean_bounded_str(payload.get("user_organization"), 300),
        "details": _clean_bounded_str(payload.get("details"), 4000),
        "citations_count": citations_count,
        "assigned_desk": "Ministry of Ayush / AIIA-ICAINE IP Facilitation Cell",
        "expected_response_hours": 48,
        "facilitator_notes": "Assigned to empanelled AYUSH Patent Attorney / Regulatory Facilitator. Client will be contacted via registered email.",
    }
    if email_status == "invalid_email_ignored":
        ticket["facilitator_notes"] = (
            "Provided email address was malformed and was not recorded. "
            + ticket["facilitator_notes"]
        )

    _ESCALATION_TICKETS[ticket_id] = ticket
    while len(_ESCALATION_TICKETS) > _MAX_MEMORY_RECORDS:
        del _ESCALATION_TICKETS[next(iter(_ESCALATION_TICKETS))]
    
    # Log to DPDP audit trail
    log_audit_event({
        "event_type": "human_escalation_submitted",
        "ticket_id": ticket_id,
        "query_hash": hashlib.sha256(ticket["query"].encode()).hexdigest()[:12],
        "jurisdiction": ticket["jurisdiction"],
        "assigned_desk": ticket["assigned_desk"],
        "timestamp": timestamp,
    })
    
    return ticket


def get_escalation_ticket(ticket_id: str) -> Optional[Dict[str, Any]]:
    return _ESCALATION_TICKETS.get(ticket_id)


# ---------------------------------------------------------------------------
# 6. Section 3(p) & TKDL Patentability Pre-Screener
# ---------------------------------------------------------------------------

_CLASSICAL_TEXT_KEYWORDS = (
    "charaka", "sushruta", "ashtanga", "bhavaprakasha", "sharangdhara",
    "madhava", "bhaishajya", "sahastrayoga", "pharmacopoeia", "samhita",
    "nighantu", "rasatarangini", "yogaratnakara", "first schedule",
    "schedule a", "classical", "afi", "api", "vedic",
)

_CLASSICAL_PREP_KEYWORDS = (
    "kwatha", "kashaya", "churna", "vati", "guggulu", "asava", "arishta",
    "taila", "ghrita", "avaleha", "bhasma", "pishti", "decoction",
    "traditional", "infusion", "paste", "lepa", "panchagavya",
)

_KNOWN_AYURVEDA_HERBS = (
    "ashwagandha", "withania", "turmeric", "haridra", "curcuma", "curcumin",
    "brahmi", "bacopa", "tulsi", "ocimum", "amla", "amalaki", "emblica",
    "neem", "nimba", "azadirachta", "giloy", "guduchi", "tinospora",
    "shatavari", "asparagus", "guggul", "commiphora", "pippali", "maricha",
    "shunthi", "haritaki", "bibhitaki", "triphala", "chyawanprash",
    "trikatu", "dashamoola", "kumkumadi", "shankhapushpi", "saffron",
    "kesar", "cardamom", "ela", "arjuna", "karela", "moringa", "fenugreek",
)

_TECHNICAL_ADVANCE_KEYWORDS = (
    "supercritical", "co2", "ultrasonic", "microwave", "nano", "liposom",
    "phytosom", "standardized", "standardised", "fraction", "hplc",
    "chromatograph", "purified", "isolated", "bioavailability",
    "pharmacokinetic", "synerg", "unexpected", "non-obvious", "new indication",
    "novel process", "enzymatic", "microencapsulat", "phytopharmaceutical",
    "enhanced efficacy", "clinical trial", "sustained release", "2x", "3x", "4x", "5x",
)

_ADMIXTURE_KEYWORDS = (
    "mere admixture", "admixture", "simple mixture", "powder mix",
    "aggregation", "known properties", "same use", "traditional use",
    "identical", "blend of", "dry mix",
)


def _normalize_text_field(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, list):
        return ", ".join(str(x).strip() for x in val if str(x).strip())
    return str(val).strip()


def _is_truthy_origin(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    if val is None:
        return True
    s = str(val).strip().lower()
    if s in ("false", "no", "0", "foreign", "outside india", "non-indian"):
        return False
    return True


def analyze_patentability(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Deterministic Section 3(p), §3(e), §3(d), §10(4)(d) & TKDL pre-screener for Ayurvedic inventions."""
    payload = payload or {}
    ingredients = _normalize_text_field(payload.get("ingredients") or payload.get("ingredients_list"))
    classical_ref = _normalize_text_field(payload.get("classical_reference"))
    extraction_method = _normalize_text_field(payload.get("extraction_method"))
    novelty_claim = _normalize_text_field(payload.get("novelty_claim"))
    raw_bio_origin = payload.get("bio_origin_india")
    if raw_bio_origin is None:
        raw_bio_origin = payload.get("sourced_from_india")
    if raw_bio_origin is None:
        raw_bio_origin = payload.get("biological_origin")
    bio_origin_india = _is_truthy_origin(raw_bio_origin)

    is_empty_submission = not ingredients and not extraction_method and not novelty_claim

    ref_lower = classical_ref.lower().replace("_", " ")
    ing_lower = ingredients.lower().replace("_", " ")
    ext_lower = extraction_method.lower().replace("_", " ")
    nov_lower = novelty_claim.lower().replace("_", " ")
    combined = f"{ing_lower} {ref_lower} {ext_lower} {nov_lower}"

    no_classical_ref = ref_lower in ("", "none", "no", "n/a", "na", "nil", "not applicable", "unsure")
    has_classical_ref = (not no_classical_ref) or any(kw in ref_lower for kw in _CLASSICAL_TEXT_KEYWORDS)
    has_classical_prep = any(kw in ext_lower or kw in nov_lower for kw in _CLASSICAL_PREP_KEYWORDS)
    has_known_herb = any(kw in combined for kw in _KNOWN_AYURVEDA_HERBS)
    has_technical_advance = any(kw in ext_lower or kw in nov_lower for kw in _TECHNICAL_ADVANCE_KEYWORDS)
    has_synergy_claim = any(kw in nov_lower for kw in ("synerg", "unexpected", "bioavailability", "enhanced efficacy", "clinical", "non-obvious", "novel process"))
    has_mere_admixture = any(kw in nov_lower or kw in ext_lower for kw in _ADMIXTURE_KEYWORDS)

    statutory_bars: List[Dict[str, str]] = []

    def _add_bar(section: str, status: str, explanation: str) -> None:
        statutory_bars.append({
            "section": section,
            "status": status,
            "explanation": explanation,
            "reason": explanation,
        })

    if is_empty_submission:
        risk_level = "MEDIUM"
        section_3p_triggered = False
        tkdl_overlap_risk = "MEDIUM"
        recommended_route = "Incomplete Input — Enter Botanical Ingredients & Process Details"
        _add_bar(
            "Patents Act §3(p) / §3(e)",
            "PENDING_INPUT",
            "Enter botanical ingredients, extraction method, and novelty claim to complete §3(p) and §3(e) screening.",
        )
    elif (has_classical_ref and not has_technical_advance) or (has_classical_prep and not has_technical_advance) or (has_mere_admixture and not has_technical_advance):
        risk_level = "HIGH"
        section_3p_triggered = True
        tkdl_overlap_risk = "HIGH" if (has_classical_ref or has_classical_prep or has_known_herb) else "MEDIUM"
        if has_classical_ref or has_classical_prep:
            recommended_route = "Classical License (Schedule A) — Patent Barred under §3(p)"
        else:
            recommended_route = "Trade Secret + Trademark / Proprietary SLA License"

        _add_bar(
            "Patents Act §3(p)",
            "TRIGGERED",
            "An invention that is in effect traditional knowledge or an aggregation/duplication of known properties "
            "of traditionally known components is not patentable (affirmed in Zero Brand Zone v. Controller, Madras HC 2024).",
        )
        _add_bar(
            "Patents Act §3(e)",
            "TRIGGERED",
            "A substance obtained by a mere admixture resulting only in the aggregation of the properties of its "
            "components is barred unless unexpected synergistic technical effect is proven with experimental data.",
        )
        if has_known_herb or has_classical_ref:
            _add_bar(
                "Patents Act §3(d)",
                "TRIGGERED",
                "New forms or extracts of known substances are unpatentable unless significant enhancement of known "
                "therapeutic efficacy is demonstrated.",
            )
    elif has_technical_advance and (has_classical_ref or has_classical_prep):
        risk_level = "MEDIUM"
        section_3p_triggered = False
        tkdl_overlap_risk = "MEDIUM"
        recommended_route = "Process Patent + Standardized Extract / Phytopharmaceutical"

        _add_bar(
            "Patents Act §3(p)",
            "CAUTION",
            "Classical text / traditional preparation overlap will trigger a TKDL examiner search. Per Shaafi Naturcure v. "
            "Controller (Delhi HC 2026), §3(p) does not bar TK-adjacent inventions if a non-obvious technical advance is proved.",
        )
        if not has_synergy_claim:
            _add_bar(
                "Patents Act §3(e)",
                "CAUTION",
                "Multi-herb compositions require comparative experimental data showing synergistic effect beyond additive properties.",
            )
        _add_bar(
            "Patents Act §3(d)",
            "CAUTION",
            "Standardized extracts or novel delivery forms of known herbs must demonstrate measurable pharmacokinetic or therapeutic improvement.",
        )
    elif has_technical_advance:
        risk_level = "LOW"
        section_3p_triggered = False
        tkdl_overlap_risk = "MEDIUM" if has_known_herb else "LOW"
        recommended_route = "Process Patent + Standardized Extract / Phytopharmaceutical"

        if not has_synergy_claim and ("," in ingredients or "and" in ing_lower):
            _add_bar(
                "Patents Act §3(e)",
                "CONDITIONAL",
                "Include comparative bio-assay / synergy data in the complete specification to preempt §3(e) admixture objections.",
            )
        if has_known_herb:
            _add_bar(
                "Patents Act §3(d)",
                "CONDITIONAL",
                "Document enhanced bioavailability or therapeutic efficacy over crude herb extracts to satisfy §3(d).",
            )
    elif has_known_herb:
        risk_level = "HIGH"
        section_3p_triggered = True
        tkdl_overlap_risk = "HIGH"
        recommended_route = "Trade Secret + Trademark / Proprietary SLA License"
        _add_bar(
            "Patents Act §3(p)",
            "TRIGGERED",
            "Using well-known Ayurvedic botanicals without a clearly defined non-obvious extraction process or synergistic "
            "technical advance faces high §3(p) and TKDL prior-art rejection risk.",
        )
        _add_bar(
            "Patents Act §3(e)",
            "TRIGGERED",
            "Absent experimental synergy data, combining known botanicals is treated as a mere admixture under §3(e).",
        )
    else:
        risk_level = "MEDIUM"
        section_3p_triggered = False
        tkdl_overlap_risk = "MEDIUM"
        recommended_route = "Process Patent + Standardized Extract / Phytopharmaceutical"
        _add_bar(
            "Patents Act §3(e)",
            "CAUTION",
            "Provide detailed process parameters, marker standardization, and experimental synergy evidence before filing.",
        )

    if bio_origin_india:
        nba_abs_required = True
        nba_abs_explanation = (
            "Indian biological resources require mandatory geographical origin disclosure in the patent specification under "
            "Patents Act §10(4)(d) proviso (ii)(D), plus NBA Form III registration (Indian entities, ₹500) or prior approval "
            "(foreign/foreign-controlled entities under §3(2), ₹10,000) before patent grant under Biological Diversity Act §6."
        )
        _add_bar(
            "Patents Act §10(4)(d)",
            "MANDATORY",
            "Mandatory disclosure of source and geographical origin (State/District) of all Indian biological materials "
            "in the patent specification, paired with NBA Form III compliance before grant.",
        )
    else:
        nba_abs_required = False
        nba_abs_explanation = (
            "No Indian biological resource declared; Biological Diversity Act §6 NBA Form III is not triggered unless Indian "
            "genetic resources or associated Indian Traditional Knowledge are utilized. Confirm Nagoya Protocol / origin rules in source country."
        )

    actionable_steps: List[str] = []
    if is_empty_submission:
        actionable_steps.append(
            "Enter botanical ingredients, extraction process, and novelty claim to run a complete §3(p), §3(e), and TKDL patentability assessment."
        )
    elif section_3p_triggered:
        actionable_steps.append(
            "Do not file a bare composition patent claiming known therapeutic properties; evaluate State Licensing Authority (SLA) Classical or Proprietary Ayurvedic license or Trade Secret + Trademark (Form TM-A) protection."
        )
        actionable_steps.append(
            "Conduct a prior-art differentiation review against First Schedule authoritative texts and published botanical literature."
        )
    else:
        actionable_steps.append(
            "Draft claims focusing on specific process parameters (solvent ratio, temperature, pressure, particle size), standardized bioactive marker ranges, and comparative synergy/bioavailability data."
        )
        actionable_steps.append(
            "File Patent Form 1 (with §10(4)(d) source disclosure) and Form 18/18A (expedited examination for AYUSH startups/female applicants)."
        )

    if nba_abs_required:
        actionable_steps.append(
            "Submit NBA Form III on absefiling.nbaindia.in prior to patent grant and retain supplier/harvest district invoices for §10(4)(d) verification."
        )

    actionable_steps.append(
        "Review brand naming and packaging claims under Trade Marks Act §9(1)(b) and Drugs & Magic Remedies Act 1954 before launch."
    )

    citations = [
        {
            "title": "The Patents Act, 1970 (consolidated up to 1 Aug 2024) — IP India",
            "citation": "Sections 3(p), 3(e), 3(d), and 10(4)(d) proviso (ii)(D)",
            "url": "https://ipindia.gov.in/frontend/pdf/patents/1_113_1_The_Patents_Act__1970___incorporating_all_amendments_till_1-08-2024.pdf",
        },
        {
            "title": "The Biological Diversity (Amendment) Act, 2023 (No. 10 of 2023)",
            "citation": "Section 6(1) & 6(1A) — NBA Prior Approval / Registration for IPR",
            "url": "https://egazette.gov.in/WritereadData/2023/247815.pdf",
        },
        {
            "title": "Traditional Knowledge Digital Library (CSIR - Ministry of Ayush)",
            "citation": "TKDL Defensive Prior Art Database",
            "url": "https://www.tkdl.res.in",
        },
    ]
    if section_3p_triggered:
        citations.append({
            "title": "The Drugs and Cosmetics Act, 1940 — CDSCO",
            "citation": "Section 3(a) & First Schedule (Authoritative Ayurvedic Texts)",
            "url": "https://cdsco.gov.in/opencms/export/sites/CDSCO_WEB/Pdf-documents/acts_rules/2016DrugsandCosmeticsAct1940Rules1945.pdf",
        })

    log_audit_event({
        "event_type": "patent_screener_checked",
        "risk_level": risk_level,
        "section_3p_triggered": section_3p_triggered,
        "tkdl_overlap_risk": tkdl_overlap_risk,
        "nba_abs_required": nba_abs_required,
        "input_hash": hashlib.sha256(
            f"{ingredients}|{classical_ref}|{extraction_method}|{novelty_claim}".encode("utf-8")
        ).hexdigest()[:12],
    })

    tkdl_overlap_msg = (
        f"{tkdl_overlap_risk} — Mandatory examiner TKDL prior-art screening applies at IP India (tkdl.res.in)."
        if tkdl_overlap_risk != "LOW"
        else "LOW — Novel standardized fraction; routine TKDL examiner check still applies at IP India (tkdl.res.in)."
    )

    return {
        "risk_level": risk_level,
        "section_3p_triggered": section_3p_triggered,
        "tkdl_overlap_risk": tkdl_overlap_risk,
        "tkdl_overlap": tkdl_overlap_msg,
        "recommended_route": recommended_route,
        "statutory_bars": statutory_bars,
        "nba_abs_required": nba_abs_required,
        "nba_abs_explanation": nba_abs_explanation,
        "nba_abs_alert": nba_abs_explanation,
        "actionable_steps": actionable_steps,
        "citations": citations,
    }


# ---------------------------------------------------------------------------
# 7. Regulatory & IP Regime Comparison Matrix
# ---------------------------------------------------------------------------

REGIME_COMPARISON: Dict[str, Any] = {
    "indian_tracks": [
        {
            "track": "Classical Medicine",
            "name": "Classical Medicine",
            "legal_basis": "Drugs & Cosmetics Act, 1940 §3(a) & First Schedule (54 texts)",
            "authority": "State Licensing Authority (SLA) / Ministry of Ayush",
            "patentability_3p": "Barred under Patents Act §3(p) & TKDL prior art",
            "ip_protection": "Barred under Patents Act §3(p); protect via Trademark (Form TM-A) & GI origin",
            "clinical_safety_data": "Exempt under D&C Rule 158-B (empirical textual use)",
            "evidence_required": "Exempt under D&C Rule 158-B (First Schedule textual citation)",
            "abs_trigger": "Cultivated herbs / registered AYUSH vaids exempt (BDA 2023 §7); commercial wild access requires SBB intimation",
            "abs_tk_duty": "BDA 2023 §7 practitioner/cultivator exemption; SBB Form I for commercial wild sourcing",
            "timeline": "30 - 60 days (SLA manufacturing licence)",
            "typical_fee": "₹1,000 - ₹5,000 (State SLA fee) + ₹4,500 TM-A (brand)",
            "cost_range": "₹1,000 - ₹5,000 (SLA) + ₹4,500 (TM-A)",
        },
        {
            "track": "Proprietary Ayurvedic Medicine",
            "name": "Proprietary Ayurvedic Medicine",
            "legal_basis": "Drugs & Cosmetics Act, 1940 §3(h) & Rule 158-B(II)",
            "authority": "State Licensing Authority (SLA) / AYUSH",
            "patentability_3p": "Only if novel process or non-obvious synergistic advance proven (Shaafi Naturcure 2026)",
            "ip_protection": "Process/synergistic patent (if non-obvious) + Trademark (Class 5) + Trade Secret",
            "clinical_safety_data": "Safety & efficacy / pilot proof required per Rule 158-B",
            "evidence_required": "Safety & pilot efficacy data under Rule 158-B(II)",
            "abs_trigger": "NBA Form III if patented; SBB Form I for commercial bio-resource access (0.2% - 0.6% ABS)",
            "abs_tk_duty": "NBA Form III prior to patent grant; SBB Form I for commercial bio-resource access",
            "timeline": "60 - 120 days (SLA); 12 - 18 months (Form 18A expedited patent)",
            "typical_fee": "₹1,600 - ₹8,000 (Patent Form 1) + ₹500 (NBA Form III)",
            "cost_range": "₹1,600 - ₹8,000 (Form 1) + ₹500 (NBA Form III)",
        },
        {
            "track": "Phytopharmaceutical",
            "name": "Phytopharmaceutical",
            "legal_basis": "New Drugs & Clinical Trials Rules, 2019 (Schedule Y / CDSCO)",
            "authority": "CDSCO (Central Drugs Standard Control Organisation)",
            "patentability_3p": "High (purified, standardized ≥4 bioactive markers & novel therapeutic evidence)",
            "ip_protection": "Product/Process Patent (purified ≥4 bioactive markers) + Regulatory Data Exclusivity",
            "clinical_safety_data": "Full Phase I - III clinical trials & CMC standardization mandatory",
            "evidence_required": "Phase I - III clinical trials & ≥4 marker CMC dossier",
            "abs_trigger": "Mandatory NBA Form III (IPR) & Form I (foreign §3(2) access) + §10(4)(d) origin disclosure",
            "abs_tk_duty": "Mandatory §10(4)(d) source disclosure + NBA Form III before patent grant",
            "timeline": "18 - 36+ months (regulatory trials & patent grant)",
            "typical_fee": "₹50,000 - ₹2,50,000 (CDSCO IND/NDA fees) + ₹5,600 - ₹28,000 (IP India startup/large)",
            "cost_range": "₹50,000 - ₹2,50,000 (CDSCO) + ₹5,600+ (IP India)",
        },
        {
            "track": "Ayurveda-Aahar",
            "name": "Ayurveda-Aahar",
            "legal_basis": "FSS (Ayurveda Aahara) Regulations, 2022 & FSSAI Order 25 Jul 2025",
            "authority": "FSSAI (FoSCoS Kind of Business 102)",
            "patentability_3p": "Recipes in Cat. 102.1 (91 texts) barred under §3(p); novel food processing patentable",
            "ip_protection": "Trademark (Class 29/30) + Industrial Design (packaging) + Novel Processing Patent",
            "clinical_safety_data": "Cat. 102.1 expedited; Cat. 102.2 - 102.4 need FSSAI expert panel safety dossier",
            "evidence_required": "Cat. 102.1 pre-approved recipe mapping or 102.2–102.4 FSSAI safety dossier",
            "abs_trigger": "SBB Form I for commercial botanical sourcing; no Schedule E-1 herbs, bhasmas or pishtis",
            "abs_tk_duty": "SBB Form I commercial intimation; strict ban on Schedule E-1 herbs, bhasmas & pishtis",
            "timeline": "30 - 60 days (Cat. 102.1 Central Licence)",
            "typical_fee": "₹7,500 + 18% GST annually (FoSCoS Central Licence) + ₹4,500 (TM-A)",
            "cost_range": "₹7,500 + 18% GST/yr (FoSCoS) + ₹4,500 (TM-A)",
        },
        {
            "track": "Ayurvedic Cosmetic",
            "name": "Ayurvedic Cosmetic",
            "legal_basis": "Cosmetics Rules, 2020 (under Drugs & Cosmetics Act, 1940)",
            "authority": "State Licensing Authority (SLA) / CDSCO (SUGAM for imports)",
            "patentability_3p": "Novel delivery/emulsion systems patentable; bare herbal pastes barred under §3(p)/§3(e)",
            "ip_protection": "Trademark (Class 3) + Design Act 2000 (container) + Novel Formulation Patent",
            "clinical_safety_data": "Dermatological safety & stability testing (no disease-cure claims allowed)",
            "evidence_required": "Dermatological safety & stability report (no therapeutic cure claims)",
            "abs_trigger": "SBB Form I / NBA Form III if bio-resource-based patent or foreign entity",
            "abs_tk_duty": "SBB Form I for commercial sourcing; NBA Form III if patented",
            "timeline": "30 - 60 days (manufacturing licence)",
            "typical_fee": "₹2,000 - ₹10,000 (SLA cosmetic licence) + ₹4,500 (Class 3 TM-A)",
            "cost_range": "₹2,000 - ₹10,000 (SLA) + ₹4,500 (Class 3 TM-A)",
        },
        {
            "track": "Patentable Novel Formulation",
            "name": "Patentable Novel Formulation",
            "legal_basis": "Patents Act, 1970 §§2(1)(j), 3(d), 3(e), 3(p), 10(4)(d) & Rules 2024",
            "authority": "Office of CGPDTM (IP India) & NBA (for Indian bio-resources)",
            "patentability_3p": "Patentable when inventive step, non-obvious synergy, or novel standardized process is established",
            "ip_protection": "20-year Indian Patent (Product/Process) + PCT International Priority",
            "clinical_safety_data": "In-vitro / in-vivo efficacy & synergy data required in complete specification",
            "evidence_required": "Experimental synergy, enhanced bioavailability & process parameter data",
            "abs_trigger": "Mandatory §10(4)(d) source disclosure + NBA Form III before patent grant",
            "abs_tk_duty": "Mandatory §10(4)(d) geographical origin disclosure + NBA Form III before grant",
            "timeline": "12 - 18 months (Form 18A expedited) / 24 - 48 months (standard)",
            "typical_fee": "₹1,600 (Form 1) + ₹8,000 (Form 18A startup) + ₹500 (NBA Form III)",
            "cost_range": "₹1,600 (Form 1) + ₹8,000 (Form 18A) + ₹500 (NBA)",
        },
    ],
    "international_routes": [
        {
            "route": "PCT (Patents)",
            "name": "PCT (Patents)",
            "scope": "150+ Contracting States via single international patent filing",
            "ip_protection": "150+ Contracting States via single international patent filing",
            "admin_body": "WIPO & Receiving Office India (RO/IN)",
            "filing_requirement": "Single international application (PCT/RO/101); Indian resident inventors require Foreign Filing Licence (§39) if no prior Indian filing",
            "evidence_required": "PCT/RO/101 specification; §39 Foreign Filing Licence if no prior Indian filing",
            "timeline": "30 / 31 months from priority date to enter national/regional phases",
            "cost_range": "₹3,200 - ₹8,000 (RO/IN) + 1,330 CHF WIPO fee (90% off for Indian individuals)",
            "key_rule": "International Search Report (ISR) screens global prior art including TKDL; BDA §6 NBA approval required for foreign IPRs on Indian bio-resources",
            "abs_tk_duty": "ISR screens TKDL prior art; BDA §6 NBA approval/registration required",
        },
        {
            "route": "Madrid System (Trademarks)",
            "name": "Madrid System (Trademarks)",
            "scope": "130+ countries via single international trademark registration",
            "ip_protection": "130+ countries via single international trademark registration",
            "admin_body": "WIPO & IP India (Office of Origin)",
            "filing_requirement": "Form MM2 anchored on an existing Indian basic application or registration (Form TM-A)",
            "evidence_required": "Form MM2 anchored on active Indian Form TM-A basic application/registration",
            "timeline": "12 - 18 months for designated member examination; 10-year renewable term",
            "cost_range": "₹2,000 (IP India) + 653 / 903 CHF WIPO basic fee + country fees",
            "key_rule": "5-year central attack dependency on the basic Indian mark; avoid generic Sanskrit terms like Triphala without distinctive branding",
            "abs_tk_duty": "5-year central attack dependency; generic Sanskrit names refused",
        },
        {
            "route": "Hague System (Designs)",
            "name": "Hague System (Designs)",
            "scope": "Industrial designs (ornamental bottle shapes, Ayurvedic packaging, containers) across 90+ territories",
            "ip_protection": "Ornamental bottle shapes, packaging & containers across 90+ territories",
            "admin_body": "WIPO International Bureau",
            "filing_requirement": "Direct international design deposit (up to 100 designs in one Locarno class); India is not yet a Hague contracting party, so Indian nationals file via domicile/establishment in a member state or national filings",
            "evidence_required": "Direct design deposit (India is not yet a Hague member — requires member domicile/establishment or national route)",
            "timeline": "Publication typically 6 - 12 months; initial 5-year term renewable",
            "cost_range": "397 CHF basic fee (WIPO schedule) + designation fees",
            "key_rule": "Protects ornamental visual appearance only (not therapeutic composition); complements Indian Designs Act 2000 registration",
            "abs_tk_duty": "Protects visual appearance only (not formulation); complements Indian Designs Act 2000",
        },
        {
            "route": "WIPO GRATK Treaty & Nagoya Protocol",
            "name": "WIPO GRATK Treaty & Nagoya Protocol",
            "scope": "Global Genetic Resources & Associated Traditional Knowledge (GRATK) disclosure and Access & Benefit Sharing (ABS)",
            "ip_protection": "Global origin disclosure & ABS compliance across CBD / WIPO member states",
            "admin_body": "WIPO (GRATK Treaty 2024) & CBD / NBA (Nagoya Protocol)",
            "filing_requirement": "Mandatory patent disclosure of country of origin of genetic resources and source of associated TK; PIC, MAT & IRCC certificate",
            "evidence_required": "Country/source disclosure of GR & TK + PIC, MAT & IRCC certificate",
            "timeline": "Prior Informed Consent (PIC) & Mutually Agreed Terms (MAT) before cross-border access/commercialization",
            "cost_range": "Statutory ABS fee + negotiated Mutually Agreed Terms (MAT) benefit sharing",
            "key_rule": "Aligns global patent systems with India's §10(4)(d) & BDA §6; non-disclosure or misappropriation risks patent invalidation or sanctions",
            "abs_tk_duty": "Aligns global patent disclosure with India §10(4)(d) & BDA §6; non-disclosure risks sanctions",
        },
    ],
}

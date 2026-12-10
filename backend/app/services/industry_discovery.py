"""Location-based nearby recycling industry discovery and community directory.

Combines a curated directory of web-verified Indian e-waste & agricultural waste
recycling industries with user-added local industries persisted in SQLite,
geocodes arbitrary city/location queries via Open-Meteo, and scores proximity
plus material compatibility so listings always match nearby buyers without
requiring any admin approval workflow.
"""

from __future__ import annotations

import json
import math
import sqlite3
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any, cast
from urllib.parse import quote_plus

import httpx

from app.core.config import BACKEND_DIR, get_settings
from app.schemas.industry import NearbyIndustryCreate, NearbyIndustryOut
from app.schemas.listing import WasteCategory

DEFAULT_DB_PATH = BACKEND_DIR / "data" / "industries.db"

# Verified real-world recycling & biomass facilities discovered via web search across India.
WEB_RECYCLING_INDUSTRIES: list[dict[str, Any]] = [
    # --- Karnataka E-Waste & Collection Hubs ---
    {
        "industry_id": "web:e-parisaraa-bengaluru",
        "organization_name": "E-Parisaraa Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Mobile Phones", "Circuit Boards", "Printers", "Cables & Chargers", "Servers"],
        "city": "Bengaluru",
        "state": "Karnataka",
        "latitude": 13.2350,
        "longitude": 77.2430,
        "website": "https://www.ewasteindia.com",
        "source_note": "CPCB / KSPCB authorized pioneer e-waste recycler (Dabaspet)",
        "description": "Compliant dismantling, PCB processing, and institutional e-waste recovery plant near Bengaluru.",
    },
    {
        "industry_id": "web:4r-recycling-bengaluru",
        "organization_name": "4R Recycling Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Circuit Boards", "Mobile Phones", "Cables & Chargers", "IT Equipment"],
        "city": "Bengaluru",
        "state": "Karnataka",
        "latitude": 13.0285,
        "longitude": 77.5197,
        "website": "https://www.4rrecycling.com",
        "source_note": "KSPCB authorized e-waste recycler (Peenya Industrial Area)",
        "description": "Authorized electronics dismantling and corporate IT asset recovery unit in Peenya.",
    },
    {
        "industry_id": "web:terra-nova-nelamangala",
        "organization_name": "Terra Nova Eco Management Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Printers", "Circuit Boards", "Appliances", "Cables & Chargers"],
        "city": "Nelamangala",
        "state": "Karnataka",
        "latitude": 13.0998,
        "longitude": 77.3936,
        "website": None,
        "source_note": "KSPCB authorized e-waste dismantling facility",
        "description": "Regional WEEE processing and safe component channelization unit serving Karnataka.",
    },
    {
        "industry_id": "web:kg-nandini-bidadi",
        "organization_name": "K.G. Nandini Enterprises",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Cables & Chargers", "Circuit Boards", "Servers", "Telecom Gear", "Old Laptops"],
        "city": "Ramanagara",
        "state": "Karnataka",
        "latitude": 12.7980,
        "longitude": 77.3860,
        "website": None,
        "source_note": "KSPCB authorized e-waste handler (Bidadi Industrial Area)",
        "description": "Copper wire, server scrap, and circuit board recycling unit near Bidadi.",
    },
    {
        "industry_id": "web:eco-bird-bengaluru",
        "organization_name": "Eco Bird Recycling Company Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Mobile Phones", "Printers", "Cables & Chargers", "Old Laptops", "Batteries"],
        "city": "Bengaluru",
        "state": "Karnataka",
        "latitude": 12.9442,
        "longitude": 77.5236,
        "website": None,
        "source_note": "KSPCB authorized e-waste recycler (Nayandahalli)",
        "description": "Refurbishment, data sanitization, and precious-metal recovery for discarded electronics.",
    },
    {
        "industry_id": "web:earth-sense-harohalli",
        "organization_name": "Earth Sense Recycle Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Mobile Phones", "Circuit Boards", "Batteries", "Servers"],
        "city": "Harohalli",
        "state": "Karnataka",
        "latitude": 12.6710,
        "longitude": 77.4560,
        "website": "https://www.earthsense.in",
        "source_note": "KSPCB / CPCB registered ITAD & e-waste recycler",
        "description": "Enterprise IT asset disposal and automated e-waste shredding plant.",
    },
    {
        "industry_id": "web:e-wardd-mysuru",
        "organization_name": "E-Wardd Recycling Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Circuit Boards", "Printers", "Mobile Phones", "Cables & Chargers"],
        "city": "Mysuru",
        "state": "Karnataka",
        "latitude": 12.3578,
        "longitude": 76.5975,
        "website": None,
        "source_note": "KSPCB authorized recycler (Hebbal Industrial Area, Mysuru)",
        "description": "Full-service e-waste dismantling and pickup service across Southern Karnataka.",
    },
    {
        "industry_id": "web:mkk-ewaste-dharwad",
        "organization_name": "MKK E-Waste Recyclers",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Circuit Boards", "Old Laptops", "Cables & Chargers", "Mobile Phones", "Printers"],
        "city": "Dharwad",
        "state": "Karnataka",
        "latitude": 15.4950,
        "longitude": 74.9850,
        "website": "https://www.kingmkk.com",
        "source_note": "KSPCB authorized recycler (Belur Industrial Area, Hubballi-Dharwad)",
        "description": "Precious metal extraction and PCB recycling serving North Karnataka, Ballari & Belagavi.",
    },
    {
        "industry_id": "web:binbag-ballari-hub",
        "organization_name": "Binbag Recycling Services (North KA Pickup)",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Mobile Phones", "Cables & Chargers", "Printers", "Circuit Boards"],
        "city": "Ballari",
        "state": "Karnataka",
        "latitude": 15.1394,
        "longitude": 76.9214,
        "website": "https://www.binbag.in",
        "source_note": "Regional e-waste aggregator & CPCB channelization partner",
        "description": "Doorstep institutional & consumer e-waste pickup linking Ballari & Koppal to authorized plants.",
    },
    {
        "industry_id": "web:saahas-mangaluru",
        "organization_name": "Saahas Zero Waste Collection Hub",
        "partner_type": "recycler",
        "waste_categories": ["electronic", "agricultural"],
        "materials": ["Old Laptops", "Mobile Phones", "Cables & Chargers", "Organic Waste", "Biomass"],
        "city": "Mangaluru",
        "state": "Karnataka",
        "latitude": 12.9141,
        "longitude": 74.8560,
        "website": "https://saahaszerowaste.com",
        "source_note": "Authorized waste channelization & collection partner",
        "description": "Scheduled e-waste and organic resource recovery network in Coastal Karnataka.",
    },
    # --- Karnataka, AP & Telangana Agro-Waste & Biomass Industries ---
    {
        "industry_id": "web:ballari-agro-biomass",
        "organization_name": "Ballari–Koppal Agro Biomass & Husk Processors",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Rice Husk", "Paddy Straw", "Cotton Stalk", "Maize Cobs", "Sugarcane Bagasse"],
        "city": "Hospet",
        "state": "Karnataka",
        "latitude": 15.2689,
        "longitude": 76.3909,
        "website": None,
        "source_note": "Regional Tungabhadra belt rice-mill & biomass briquette cluster",
        "description": "Purchases paddy straw, rice husk, and crop stalks for boiler briquettes across Ballari–Koppal.",
    },
    {
        "industry_id": "web:t-and-h-nandyal",
        "organization_name": "T And H Industries Private Limited",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Rice Husk", "Paddy Straw", "Maize Cobs", "Groundnut Shells", "Crop Residue"],
        "city": "Nandyal",
        "state": "Andhra Pradesh",
        "latitude": 15.4777,
        "longitude": 78.4836,
        "website": None,
        "source_note": "Regional agro-waste processor (Rayalaseema belt)",
        "description": "Aggregates agricultural husks and crop stalks for biomass fuel and industrial boilers.",
    },
    {
        "industry_id": "web:rythu-urja-hyderabad",
        "organization_name": "Rythu Urja Bio-Energy",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Paddy Straw", "Rice Husk", "Cotton Stalk", "Sugarcane Bagasse", "Biomass Pellets"],
        "city": "Hyderabad",
        "state": "Telangana",
        "latitude": 17.3850,
        "longitude": 78.4867,
        "website": None,
        "source_note": "Telangana biomass aggregator & pellet buyer",
        "description": "Procures baled agricultural residues and converts crop waste into clean industrial pellets.",
    },
    {
        "industry_id": "web:indahu-biomass-hyderabad",
        "organization_name": "Indahu Biomass Briquettes and Pellets LLP",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Rice Husk", "Groundnut Shells", "Cotton Stalk", "Sawdust", "Sugarcane Bagasse"],
        "city": "Hyderabad",
        "state": "Telangana",
        "latitude": 17.3110,
        "longitude": 78.4310,
        "website": None,
        "source_note": "Kattedan Industrial Estate biomass briquette manufacturer",
        "description": "High-density biofuel briquette plant purchasing dry agricultural waste across Telangana.",
    },
    {
        "industry_id": "web:laxminarayana-vizag",
        "organization_name": "Laxminarayana Recyclers LLP",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Circuit Boards", "Mobile Phones", "Printers", "Cables & Chargers"],
        "city": "Visakhapatnam",
        "state": "Andhra Pradesh",
        "latitude": 17.6690,
        "longitude": 83.1450,
        "website": "https://www.laxminarayanarecyclers.in",
        "source_note": "APPCB / CPCB authorized e-waste plant (Aganampudi)",
        "description": "Licensed electronic waste dismantling and metal recovery plant serving Coastal Andhra.",
    },
    {
        "industry_id": "web:technics-vijayawada",
        "organization_name": "Technics Infosolutions Collection Hub",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Servers", "Printers", "Cables & Chargers", "Circuit Boards"],
        "city": "Vijayawada",
        "state": "Andhra Pradesh",
        "latitude": 16.5193,
        "longitude": 80.6800,
        "website": "https://www.technics-india.com",
        "source_note": "PRO authorized e-waste collection point (Ramavarapadu)",
        "description": "IT scrap and appliance collection center serving Vijayawada, Guntur & Krishna district.",
    },
    # --- Tamil Nadu ---
    {
        "industry_id": "web:virogreen-chennai",
        "organization_name": "Virogreen India Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Mobile Phones", "Circuit Boards", "Printers", "Cables & Chargers"],
        "city": "Chennai",
        "state": "Tamil Nadu",
        "latitude": 13.0827,
        "longitude": 80.2707,
        "website": "https://www.virogreen.in",
        "source_note": "TNPCB / CPCB authorized ITAD & e-waste recycler",
        "description": "Enterprise e-waste lifecycle management, secure data destruction, and PCB recycling.",
    },
    {
        "industry_id": "web:trishyiraya-chennai",
        "organization_name": "Trishyiraya Recycling India Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Circuit Boards", "Old Laptops", "Printers", "Servers", "Telecom Gear"],
        "city": "Chennai",
        "state": "Tamil Nadu",
        "latitude": 12.9249,
        "longitude": 80.1000,
        "website": None,
        "source_note": "MEPZ-SEZ Tambaram authorized WEEE dismantler",
        "description": "Authorized industrial WEEE dismantling and precious-metal component recovery unit.",
    },
    {
        "industry_id": "web:shri-raaam-tiruvallur",
        "organization_name": "Shri Raaam Recycling",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Cables & Chargers", "Appliances", "Circuit Boards", "Printers", "Old Laptops"],
        "city": "Tiruvallur",
        "state": "Tamil Nadu",
        "latitude": 13.4060,
        "longitude": 80.1110,
        "website": None,
        "source_note": "TNPCB authorized bulk dismantler (Gummidipoondi)",
        "description": "Large-scale copper recovery and electronic dismantling near Chennai industrial corridor.",
    },
    {
        "industry_id": "web:sree-amman-salem",
        "organization_name": "Sree Amman Briquettes and Bio Fuels",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Coir Pith", "Groundnut Shells", "Sugarcane Bagasse", "Rice Husk", "Biomass Pellets"],
        "city": "Salem",
        "state": "Tamil Nadu",
        "latitude": 11.6643,
        "longitude": 78.1460,
        "website": "https://www.sreeammanbiofuels.com",
        "source_note": "South India agro-waste briquette & pellet manufacturer",
        "description": "Buys coir waste, husks, and crop residues for textile and industrial boiler fuel.",
    },
    # --- Maharashtra ---
    {
        "industry_id": "web:ecoreco-mumbai",
        "organization_name": "Eco Recycling Ltd. (Ecoreco)",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Mobile Phones", "Circuit Boards", "Batteries", "Cables & Chargers"],
        "city": "Mumbai",
        "state": "Maharashtra",
        "latitude": 19.3919,
        "longitude": 72.8397,
        "website": "https://www.ecoreco.com",
        "source_note": "CPCB / MPCB listed public e-waste company",
        "description": "Nationwide ITAD, lamp/battery recycling, and on-site mobile data destruction unit.",
    },
    {
        "industry_id": "web:recyclekaro-palghar",
        "organization_name": "Recyclekaro",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Batteries", "Circuit Boards", "Mobile Phones", "Old Laptops", "Appliances"],
        "city": "Palghar",
        "state": "Maharashtra",
        "latitude": 19.6540,
        "longitude": 73.1410,
        "website": "https://www.recyclekaro.com",
        "source_note": "MPCB authorized lithium-ion battery & e-waste plant (Wada)",
        "description": "Extracts cobalt, lithium, copper, and precious metals from discarded electronics and EV cells.",
    },
    {
        "industry_id": "web:greenzon-pune",
        "organization_name": "GreenZon Recycling Pvt. Ltd.",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Printers", "Circuit Boards", "Cables & Chargers", "Servers"],
        "city": "Pune",
        "state": "Maharashtra",
        "latitude": 18.5204,
        "longitude": 73.8567,
        "website": None,
        "source_note": "MPCB authorized B2B IT & OEM recycler",
        "description": "Specialized B2B IT hardware collection and certified electronics dismantling in Pune.",
    },
    {
        "industry_id": "web:maharashtra-biomass-nashik",
        "organization_name": "Maharashtra Biomass",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Sugarcane Bagasse", "Cotton Stalk", "Soybean Waste", "Sawdust", "Paddy Straw"],
        "city": "Nashik",
        "state": "Maharashtra",
        "latitude": 19.9975,
        "longitude": 73.7898,
        "website": None,
        "source_note": "Western India agro-waste briquette supplier",
        "description": "Processes bagasse, cotton stalks, and farm residues into industrial biofuel briquettes.",
    },
    {
        "industry_id": "web:sksc-biofuels-ahmednagar",
        "organization_name": "SKSC Bio Fuels",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Sugarcane Bagasse", "Soybean Waste", "Cotton Stalk", "Rice Husk", "Maize Cobs"],
        "city": "Ahmednagar",
        "state": "Maharashtra",
        "latitude": 19.0948,
        "longitude": 74.7480,
        "website": "https://www.sksc.co.in",
        "source_note": "SAMARTH registered agro-residue pellet manufacturer",
        "description": "Turns regional agricultural residues into densified white-coal briquettes and pellets.",
    },
    {
        "industry_id": "web:katariya-agro-nagpur",
        "organization_name": "Katariya Agro / Agro Energy Industries",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Cotton Stalk", "Paddy Straw", "Soybean Waste", "Rice Husk"],
        "city": "Nagpur",
        "state": "Maharashtra",
        "latitude": 21.1458,
        "longitude": 79.0882,
        "website": None,
        "source_note": "Vidarbha commercial agro-biofuel buyer",
        "description": "Procures cotton and soybean crop residues across Central India for power plant co-firing.",
    },
    # --- Delhi NCR, Gujarat, Punjab & Haryana ---
    {
        "industry_id": "web:attero-noida",
        "organization_name": "Attero Recycling",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Circuit Boards", "Mobile Phones", "Batteries", "Old Laptops", "Cables & Chargers"],
        "city": "Noida",
        "state": "Uttar Pradesh",
        "latitude": 28.5355,
        "longitude": 77.3910,
        "website": "https://www.attero.in",
        "source_note": "Leading CPCB metals & Li-ion e-waste recycler",
        "description": "High-recovery precious metal extraction and lithium-ion battery recycling in NCR.",
    },
    {
        "industry_id": "web:namo-ewaste-faridabad",
        "organization_name": "Namo eWaste Management",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Printers", "Servers", "Cables & Chargers", "Circuit Boards"],
        "city": "Faridabad",
        "state": "Haryana",
        "latitude": 28.4089,
        "longitude": 77.3178,
        "website": "https://www.namoewaste.com",
        "source_note": "Listed CPCB authorized ITAD & EPR recycler",
        "description": "Bulk IT asset shredding, degaussing, and e-waste recycling across Delhi NCR.",
    },
    {
        "industry_id": "web:eri-new-delhi",
        "organization_name": "E-Waste Recyclers India (ERI)",
        "partner_type": "recycler",
        "waste_categories": ["electronic"],
        "materials": ["Old Laptops", "Mobile Phones", "Printers", "Cables & Chargers", "Circuit Boards"],
        "city": "New Delhi",
        "state": "Delhi",
        "latitude": 28.5450,
        "longitude": 77.1220,
        "website": "https://www.ewasterecyclingindia.com",
        "source_note": "DPCC / CPCB authorized reverse-logistics recycler",
        "description": "Authorized e-waste collection and certified dismantling across NCR.",
    },
    {
        "industry_id": "web:pellexion-rajkot",
        "organization_name": "Pellexion Bio Energy",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Groundnut Shells", "Cotton Stalk", "Rice Husk", "Mixed Agro-Residue"],
        "city": "Rajkot",
        "state": "Gujarat",
        "latitude": 22.3039,
        "longitude": 70.8022,
        "website": None,
        "source_note": "Saurashtra 90mm biomass briquette manufacturer",
        "description": "Converts groundnut shells and cotton waste into high-GCV industrial briquettes.",
    },
    {
        "industry_id": "web:bharat-bio-kadi",
        "organization_name": "Bharat Bio Industries",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Cotton Stalk", "Groundnut Shells", "Castor Waste", "Rice Husk"],
        "city": "Kadi",
        "state": "Gujarat",
        "latitude": 23.2980,
        "longitude": 72.3340,
        "website": "https://www.bharatbioindustries.com",
        "source_note": "Gujarat white-coal briquette & pellet plant",
        "description": "Produces industrial boiler pellets from regional cotton and castor residues.",
    },
    {
        "industry_id": "web:saurashtra-agro-vadodara",
        "organization_name": "Saurashtra Agro Briquettes",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Groundnut Shells", "Peanut Husks", "Sugarcane Bagasse", "Rice Husk"],
        "city": "Vadodara",
        "state": "Gujarat",
        "latitude": 22.3072,
        "longitude": 73.1812,
        "website": None,
        "source_note": "GIDC biofuel briquette manufacturer",
        "description": "Procures peanut husks and agro-waste for clean industrial steam generation.",
    },
    {
        "industry_id": "web:badshah-energies-ludhiana",
        "organization_name": "Badshah Energies",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Paddy Straw", "Rice Husk", "Wheat Straw", "Maize Cobs"],
        "city": "Ludhiana",
        "state": "Punjab",
        "latitude": 30.9010,
        "longitude": 75.8573,
        "website": None,
        "source_note": "SAMARTH registered paddy-straw pellet supplier",
        "description": "High-capacity paddy straw aggregation and biomass pelletizing for NTPC thermal co-firing.",
    },
    {
        "industry_id": "web:sunterra-bioenergy-karnal",
        "organization_name": "Sunterra Bioenergy Pvt. Ltd.",
        "partner_type": "processor",
        "waste_categories": ["agricultural"],
        "materials": ["Mustard Stalk", "Paddy Straw", "Wheat Straw", "Sugarcane Bagasse"],
        "city": "Karnal",
        "state": "Haryana",
        "latitude": 29.6857,
        "longitude": 76.9905,
        "website": None,
        "source_note": "Haryana agricultural biomass pellet processor",
        "description": "Purchases mustard stalks, straw, and bagasse for food & textile boiler fuels.",
    },
]

# Offline fallback lookup for common Indian cities/towns so distance calculation works offline too.
KNOWN_CITY_COORDS: dict[str, tuple[float, float]] = {
    "ballari": (15.1394, 76.9214),
    "bellary": (15.1394, 76.9214),
    "hospet": (15.2689, 76.3909),
    "hosapete": (15.2689, 76.3909),
    "koppal": (15.3455, 76.1548),
    "raichur": (16.2076, 77.3463),
    "anantapur": (14.6819, 77.6006),
    "kurnool": (15.8281, 78.0373),
    "nandyal": (15.4777, 78.4836),
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mysuru": (12.2958, 76.6394),
    "mysore": (12.2958, 76.6394),
    "dharwad": (15.4589, 75.0078),
    "hubballi": (15.3647, 75.1240),
    "belagavi": (15.8497, 74.4977),
    "kalaburagi": (17.3297, 76.8343),
    "mangaluru": (12.9141, 74.8560),
    "tumakuru": (13.3379, 77.1173),
    "davangere": (14.4644, 75.9218),
    "shivamogga": (13.9299, 75.5681),
    "hyderabad": (17.3850, 78.4867),
    "vijayawada": (16.5062, 80.6480),
    "guntur": (16.3067, 80.4365),
    "visakhapatnam": (17.6868, 83.2185),
    "tirupati": (13.6288, 79.4192),
    "chennai": (13.0827, 80.2707),
    "salem": (11.6643, 78.1460),
    "coimbatore": (11.0168, 76.9558),
    "mumbai": (19.0760, 72.8777),
    "pune": (18.5204, 73.8567),
    "nashik": (19.9975, 73.7898),
    "ahmednagar": (19.0948, 74.7480),
    "nagpur": (21.1458, 79.0882),
    "delhi": (28.6139, 77.2090),
    "new delhi": (28.6139, 77.2090),
    "noida": (28.5355, 77.3910),
    "faridabad": (28.4089, 77.3178),
    "gurugram": (28.4595, 77.0266),
    "ahmedabad": (23.0225, 72.5714),
    "vadodara": (22.3072, 73.1812),
    "rajkot": (22.3039, 70.8022),
    "ludhiana": (30.9010, 75.8573),
    "karnal": (29.6857, 76.9905),
}


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle Haversine distance in kilometers, rounded to 1 decimal."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a))), 1)


def _google_maps_url(name: str, city: str, state: str) -> str:
    query = " ".join(part for part in (name, city, state) if part).strip()
    return f"https://www.google.com/maps/search/?api=1&query={quote_plus(query)}"


@lru_cache(maxsize=256)
def geocode_location(location: str) -> tuple[float, float] | None:
    """Resolve a city/district string into (latitude, longitude).

    Checks the local Indian city coordinates lookup first, and if needed queries
    Open-Meteo's geocoding API when network calls are enabled (non-empty service key).
    """
    cleaned = (location or "").strip()
    if not cleaned:
        return None

    parts = [p.strip() for p in cleaned.split(",") if p.strip()]
    for candidate in [*parts, cleaned]:
        key = candidate.lower()
        if key in KNOWN_CITY_COORDS:
            return KNOWN_CITY_COORDS[key]
        # Partial match (e.g. "Ballari District" -> "ballari")
        for city_key, coords in KNOWN_CITY_COORDS.items():
            if city_key in key:
                return coords

    # Avoid outbound HTTP during offline unit tests (conftest clears service_role_key).
    if not get_settings().supabase_service_role_key:
        return None

    for candidate in parts[:2] or [cleaned]:
        if candidate.lower() in {"india", "karnataka", "andhra pradesh", "telangana", "maharashtra", "tamil nadu"}:
            continue
        try:
            with httpx.Client(timeout=4.0) as client:
                resp = client.get(
                    "https://geocoding-api.open-meteo.com/v1/search",
                    params={"name": candidate, "count": 1, "countryCode": "IN"},
                )
            if resp.status_code == 200:
                results = resp.json().get("results") or []
                if results:
                    return (float(results[0]["latitude"]), float(results[0]["longitude"]))
        except Exception:
            continue
    return None


def _ensure_db(db_path: Path | None = None) -> Path:
    resolved = db_path or DEFAULT_DB_PATH
    resolved.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(resolved) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS local_industries (
                industry_id TEXT PRIMARY KEY,
                organization_name TEXT NOT NULL,
                partner_type TEXT NOT NULL,
                waste_categories_json TEXT NOT NULL,
                materials_json TEXT NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                contact_phone TEXT,
                website TEXT,
                description TEXT,
                added_by TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
    return resolved


def list_local_industries(db_path: Path | None = None) -> list[dict[str, Any]]:
    resolved = _ensure_db(db_path)
    with sqlite3.connect(resolved) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM local_industries ORDER BY created_at DESC"
        ).fetchall()
    result: list[dict[str, Any]] = []
    for row in rows:
        result.append(
            {
                "industry_id": row["industry_id"],
                "organization_name": row["organization_name"],
                "partner_type": row["partner_type"],
                "waste_categories": json.loads(row["waste_categories_json"]),
                "materials": json.loads(row["materials_json"]),
                "city": row["city"],
                "state": row["state"],
                "latitude": float(row["latitude"]),
                "longitude": float(row["longitude"]),
                "contact_phone": row["contact_phone"],
                "website": row["website"],
                "description": row["description"],
                "source": "community_added",
                "source_note": "Community-added local recycling facility",
            }
        )
    return result


def add_local_industry(
    data: NearbyIndustryCreate,
    *,
    added_by: str | None = None,
    db_path: Path | None = None,
) -> NearbyIndustryOut:
    """Persist a user-submitted local recycling industry immediately (no admin approval)."""
    resolved = _ensure_db(db_path)
    lat, lon = data.latitude, data.longitude
    if lat is None or lon is None:
        coords = geocode_location(f"{data.city}, {data.state}".strip(", "))
        if coords is not None:
            lat, lon = coords
        else:
            # Default geographic center of India when offline/unresolvable
            lat, lon = 20.5937, 78.9629

    industry_id = f"local:{uuid.uuid4().hex[:12]}"
    with sqlite3.connect(resolved) as conn:
        conn.execute(
            """
            INSERT INTO local_industries (
                industry_id, organization_name, partner_type,
                waste_categories_json, materials_json,
                city, state, latitude, longitude,
                contact_phone, website, description, added_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                industry_id,
                data.organization_name.strip(),
                data.partner_type,
                json.dumps(list(dict.fromkeys(data.waste_categories))),
                json.dumps([m.strip() for m in data.materials if m.strip()]),
                data.city.strip(),
                data.state.strip(),
                float(lat),
                float(lon),
                (data.contact_phone or "").strip() or None,
                (data.website or "").strip() or None,
                (data.description or "").strip() or None,
                added_by,
            ),
        )

    return NearbyIndustryOut(
        industry_id=industry_id,
        organization_name=data.organization_name.strip(),
        partner_type=data.partner_type,
        waste_categories=list(dict.fromkeys(data.waste_categories)),
        materials=[m.strip() for m in data.materials if m.strip()],
        city=data.city.strip(),
        state=data.state.strip(),
        latitude=float(lat),
        longitude=float(lon),
        distance_km=0.0 if (data.latitude is not None and data.longitude is not None) else None,
        match_score=95.0,
        match_reason=f"Added locally in {data.city.strip()}",
        matching_factors=["Community-added local industry", f"Accepts {', '.join(data.materials[:3])}"],
        contact_phone=(data.contact_phone or "").strip() or None,
        website=(data.website or "").strip() or None,
        map_url=_google_maps_url(data.organization_name, data.city, data.state),
        source="community_added",
        source_note="Community-added local recycling facility",
        description=(data.description or "").strip() or None,
    )


def _score_industry(
    entry: dict[str, Any],
    *,
    target_coords: tuple[float, float] | None,
    location_text: str,
    category: str | None,
    material: str | None,
) -> tuple[float, float | None, str, list[str]]:
    score = 20.0
    factors: list[str] = []
    dist: float | None = None

    if target_coords is not None:
        dist = distance_km(target_coords[0], target_coords[1], entry["latitude"], entry["longitude"])
        if dist <= 35:
            score += 45.0
            factors.append(f"Very close ({dist} km away)")
        elif dist <= 120:
            score += 38.0
            factors.append(f"Nearby region ({dist} km away)")
        elif dist <= 280:
            score += 28.0
            factors.append(f"Regional hub ({dist} km away)")
        elif dist <= 550:
            score += 18.0
            factors.append(f"State corridor ({dist} km away)")
        else:
            score += 8.0
            factors.append(f"Pan-India facility ({dist} km away)")
    elif location_text:
        loc_lower = location_text.lower()
        city_lower = entry["city"].lower()
        state_lower = entry["state"].lower()
        if city_lower and city_lower in loc_lower:
            score += 35.0
            factors.append(f"Same city ({entry['city']})")
        elif state_lower and state_lower in loc_lower:
            score += 22.0
            factors.append(f"Same state ({entry['state']})")

    cats = entry.get("waste_categories") or []
    if category:
        if category in cats:
            score += 25.0
            factors.append(f"Handles {category} waste")
        else:
            # Penalize mismatched waste category strongly so agro buyers don't crowd e-waste.
            score -= 22.0
    else:
        score += 10.0

    mats = [str(m) for m in (entry.get("materials") or [])]
    if material:
        mat_tokens = [tok for tok in material.lower().replace("&", " ").split() if len(tok) >= 3]
        joined_mats = " ".join(mats).lower()
        if material.lower() in joined_mats or any(tok in joined_mats for tok in mat_tokens):
            score += 18.0
            factors.append(f"Accepts {material}")
    elif mats:
        score += 5.0

    if entry.get("source") == "community_added":
        score += 5.0
        factors.append("Added for local pickup")
    else:
        factors.append("Web-verified recycling facility")

    clamped = max(0.0, min(99.0, round(score, 1)))
    reason = "; ".join(factors[:3]) if factors else f"Recycling industry in {entry['city']}"
    return clamped, dist, reason, factors


def _normalize_category(category: str | None) -> WasteCategory | None:
    if not category:
        return None
    low = category.strip().lower()
    if low in {"e-waste", "ewaste", "e_waste", "electronic"}:
        return "electronic"
    if low == "agricultural":
        return "agricultural"
    return None


def discover_nearby_industries(
    *,
    location: str = "",
    latitude: float | None = None,
    longitude: float | None = None,
    category: str | None = None,
    material: str | None = None,
    limit: int = 12,
    db_path: Path | None = None,
) -> list[NearbyIndustryOut]:
    """Return nearby recycling industries ranked by proximity and waste compatibility."""
    norm_category = _normalize_category(category)
    target_coords: tuple[float, float] | None = None
    if latitude is not None and longitude is not None:
        target_coords = (float(latitude), float(longitude))
    elif location.strip():
        target_coords = geocode_location(location)

    combined: list[dict[str, Any]] = [
        *list_local_industries(db_path=db_path),
        *[{**item, "source": "web_directory", "contact_phone": None} for item in WEB_RECYCLING_INDUSTRIES],
    ]

    scored: list[NearbyIndustryOut] = []
    for item in combined:
        # Strict category filter when requested explicitly so e-waste searches only show e-waste buyers.
        raw_cats = item.get("waste_categories") or []
        cats: list[WasteCategory] = [
            norm for c in raw_cats if (norm := _normalize_category(str(c))) is not None
        ]
        if norm_category and norm_category not in cats:
            continue

        score, dist, reason, factors = _score_industry(
            {**item, "waste_categories": cats},
            target_coords=target_coords,
            location_text=location,
            category=norm_category,
            material=material,
        )
        scored.append(
            NearbyIndustryOut(
                industry_id=item["industry_id"],
                organization_name=item["organization_name"],
                partner_type=item["partner_type"],
                waste_categories=cast(list[WasteCategory], cats),
                materials=item.get("materials") or [],
                city=item["city"],
                state=item["state"],
                latitude=item["latitude"],
                longitude=item["longitude"],
                distance_km=dist,
                match_score=score,
                match_reason=reason,
                matching_factors=factors,
                contact_phone=item.get("contact_phone"),
                website=item.get("website"),
                map_url=_google_maps_url(item["organization_name"], item["city"], item["state"]),
                source=item["source"],
                source_note=item.get("source_note"),
                description=item.get("description"),
            )
        )

    scored.sort(
        key=lambda x: (
            -(x.match_score or 0.0),
            x.distance_km if x.distance_km is not None else 99999.0,
        )
    )
    return scored[:limit]

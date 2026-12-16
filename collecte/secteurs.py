"""Secteurs des sociétés cotées, repérées par le début de leur nom. Classement fait à la main."""
SECTEURS = {
    "Pharmacie": "SANOFI;IPSEN|;ASTRAZENECA;GSK;NOVO NORDISK A;UCB;H. LUNDBECK;ORION;RECORDATI;ALMIRALL;GRIFOLS;VALNEVA;BOIRON;EUROAPI;GUERBET;VIRBAC;VETOQUINOL",
    "Santé et maisons de retraite": "CLARIANE;EMEIS;LNA SANTE;RAMSAY GENERALE",
    "Jeux et casinos": "LA FRANCAISE DES JEUX;GROUPE PARTOUCHE;SOCIETE ANONYME DES BAINS DE MER",
    "Promotion immobilière": "NEXITY;KAUFMAN;HEXAOM",
    "Équipements médicaux": "ESSILORLUXOTTICA;BIOMERIEUX;SARTORIUS;COLOPLAST;DEMANT;GN STORE;AMPLIFON;AMPLITUDE;KONINKLIJKE PHILIPS",
    "Constructeurs automobiles": "RENAULT;STELLANTIS;VOLVO CAR;FERRARI N",
    "Équipementiers automobiles": "VALEO;FORVIA;PLASTIC OMNIUM;OPMOBILITY;COMPAGNIE GENERALE DES ETABLISSEMENTS MICHELIN;PIRELLI;BREMBO;AUTOLIV;NOKIAN;ACTIA",
    "Luxe et mode": "LVMH;KERING;HERMES;MONCLER;BURBERRY;BRUNELLO;PANDORA A;SMCP;INDUSTRIA DE DISE;INTERPARFUMS",
    "Beauté et produits ménagers": "L'OREAL;UNILEVER;RECKITT;ESSITY;SOCIETE BIC;SEB SA",
    "Boissons": "PERNOD;REMY COINTREAU;DIAGEO PLC;HEINEKEN N;CARLSBERG A;ANHEUSER;LAURENT-PERRIER;MARIE BRIZARD",
    "Agroalimentaire": "DANONE;BONDUELLE;ORKLA;DSM;SAVENCIA;FROMAGERIES;LDC",
    "Distribution": "CARREFOUR;CASINO;TESCO;COLRUYT;KESKO;FNAC;KONINKLIJKE AHOLD;MAISONS DU MONDE;ROCHE BOBOIS",
    "Télécoms": "ORANGE;ILIAD;TELEFONICA;TELENOR ASA;TELIA;KONINKLIJKE KPN;VODAFONE;BT GROUP;EUTELSAT",
    "Énergie et pétrole": "TOTALENERGIES;SHELL;BP;ENI;REPSOL;EQUINOR;ENGIE;ENEL;IBERDROLA;ELECTRICITE DE FRANCE;ØRSTED A;VEOLIA;SUEZ;RUBIS;NEOEN;VOLTALIA;ETABLISSEMENTS MAUREL;VIRIDIEN;GAZTRANSPORT",
    "Chimie et matériaux": "L'AIR LIQUIDE;ARKEMA;SOLVAY;SYENSQO;AKZO;UMICORE;COMPAGNIE DE SAINT;IMERYS;VICAT;VERALLIA;TARKETT;ERAMET;VALLOUREC",
    "Équipements électriques": "SCHNEIDER;LEGRAND;NEXANS;PRYSMIAN S;NKT;REXEL;MERSEN;ATLAS COPCO;KONE OYJ",
    "Aéronautique et défense": "SAFRAN;THALES;AIRBUS;LEONARDO;BAE SYSTEMS;SAAB;ROLLS-ROYCE HOLDINGS;LISI;LATECOERE;EXAIL;EXOSENS;ALSTOM",
    "Semi-conducteurs et réseaux": "ASML;ASM INTERNATIONAL;BE SEMICONDUCTOR;SOITEC;STMICRO;NOKIA;TELEFONAKTIEBOLAGET;EKINOPS|;LUMIBIRD;VANTIVA;ATEME",
    "Logiciels et conseil": "DASSAULT SYSTEMES;CAPGEMINI;ATOS;SOPRA STERIA;WAVESTONE;INDRA;AMADEUS;ALTEN;AUBAY;NEURONES;74SOFTWARE;OVH;UBISOFT;WORLDLINE;EDENRED|;PLANISWARE;LINEDATA;CEGEDIM;ASSYSTEM|;NACON;EQUASENS;INFOTEL;SQLI",
    "Construction": "VINCI;BOUYGUES;EIFFAGE;SKANSKA;FERROVIAL SE;SPIE SA",
    "Services aux entreprises": "PUBLICIS;TELEPERFORMANCE;RANDSTAD;WOLTERS;RELX;BUREAU VERITAS;ELIS;SODEXO;ELIOR;GROUPE CRIT;IPSOS;JCDECAUX SE;QUADIENT;DERICHEBOURG;SECHE;GL EVENTS;CATERING INTERNATIONAL",
    "Transport et tourisme": "AIR FRANCE;INTERNATIONAL CONSOLIDATED;FINNAIR;ACCOR;AEROPORTS DE PARIS;GETLINK;PIERRE ET VACANCES;COMPAGNIE DES ALPES;STEF;ID LOGISTICS;EUROPCAR",
    "Médias": "TELEVISION FRANCAISE;METROPOLE TELEVISION;NRJ;LAGARDERE;VIVENDI;BELIEVE;DEEZER;GAUMONT",
}
NOMS = {"LNA": "LNA Santé", "EMEIS": "Emeis (ex-Orpea)", "CLARIANE": "Clariane (ex-Korian)", "RAMSAY": "Ramsay Santé", "LA FRANCAISE DES JEUX": "FDJ", "GROUPE PARTOUCHE": "Partouche", "SOCIETE ANONYME DES BAINS": "Bains de Mer de Monaco", "SECHE": "Séché Environnement", "GL EVENTS": "GL events", "GAZTRANSPORT": "GTT", "KAUFMAN": "Kaufman & Broad", "CATERING": "CIS (Catering International)", "ATEME": "Ateme", "NACON": "Nacon", "ASTRAZENECA": "AstraZeneca", "ESSITY": "Essity", "ROLLS-ROYCE": "Rolls-Royce", "INDRA": "Indra", "ENEL": "Enel", "TELIA": "Telia", "RECKITT": "Reckitt", "TELEPERFORMANCE": "Teleperformance", "DASSAULT SYST": "Dassault Systèmes", "SARTORIUS": "Sartorius Stedim", "VEOLIA": "Veolia", "UBISOFT": "Ubisoft", "PERNOD": "Pernod Ricard", "BURBERRY": "Burberry", "RENAULT": "Renault", "VOLVO CAR": "Volvo Cars", "NOKIAN": "Nokian Tyres", "EUROAPI": "EuroAPI", "BELIEVE": "Believe", "LAURENT-PERRIER": "Laurent-Perrier", "MARIE BRIZARD": "Marie Brizard", "MAISONS DU": "Maisons du Monde", "GETLINK": "Getlink", "PIERRE ET": "Pierre & Vacances", "COMPAGNIE DES ALPES": "Compagnie des Alpes", "PLASTIC OMNIUM": "OPmobility (Plastic Omnium)", "LATECOERE": "Latécoère", "74SOFT": "74Software", "ELIOR": "Elior", "SOPRA": "Sopra Steria", "TELEFONICA": "Telefónica", "LAGARDERE": "Lagardère", "VIVENDI": "Vivendi", "CIE ": "Cie","L'AIR LIQUIDE": "Air Liquide", "COMPAGNIE GENERALE DES": "Michelin", "COMPAGNIE DE SAINT": "Saint-Gobain", "LVMH": "LVMH", "INDUSTRIA DE DISE": "Inditex (Zara)", "L'OREAL": "L'Oréal", "H. LUNDBECK": "Lundbeck",
        "INTERNATIONAL CONSOLIDATED": "IAG", "ANHEUSER": "AB InBev", "CASINO": "Casino", "LEONARDO": "Leonardo", "KONINKLIJKE KPN": "KPN", "KONINKLIJKE AHOLD": "Ahold Delhaize", "KONINKLIJKE PHILIPS": "Philips", "GSK": "GSK", "UCB": "UCB", "BP ": "BP", "NKT": "NKT",
        "TOTALENERGIES": "TotalEnergies", "ELECTRICITE DE FRANCE": "EDF", "HERMES": "Hermès", "SOCIETE BIC": "BIC", "SEB SA": "SEB", "REMY": "Rémy Cointreau", "BIOMERIEUX": "bioMérieux", "ESSILOR": "EssilorLuxottica", "ATLAS COPCO": "Atlas Copco", "ASML": "ASML", "ASM INT": "ASM International", "BE SEMI": "BE Semiconductor", "BAE": "BAE Systems", "RELX": "RELX", "BT GROUP": "BT Group", "VODAFONE": "Vodafone", "AMADEUS": "Amadeus", "TELEVISION FRANCAISE": "TF1", "METROPOLE TEL": "M6", "ETABLISSEMENTS MAUREL": "Maurel & Prom", "AEROPORTS": "Aéroports de Paris", "AIR FRANCE": "Air France-KLM", "RECORDATI": "Recordati", "DSM": "DSM-Firmenich", "SMCP": "SMCP", "LISI": "LISI", "SQLI": "SQLI", "OVH": "OVHcloud", "NRJ": "NRJ Group", "SPIE": "SPIE", "STEF": "STEF", "ID LOG": "ID Logistics", "JCDEC": "JCDecaux", "ENI": "Eni", "SAAB": "Saab", "ENGIE": "Engie"}


def secteur(nom):
    n = nom.upper() + "|"
    for s, l in SECTEURS.items():
        if any(n.startswith(p) for p in l.split(";")):
            return s


def joli(nom):
    n = nom.upper() + " "
    for p, j in NOMS.items():
        if n.startswith(p):
            return j
    fin_et = {"et", "des", "du", "de", "and"}
    for fin in (" SE", " SA", " S.A.", " S.P.A.", " PLC", " A/S", " N.V.", " OYJ", " ASA", " AB", " AKTIEBOLAG", " (PUBL)", " & C.", " AG", ", INC.", " S.A", " GROUPE", " SOCIEDAD ANONIMA", " SISTEMAS,"):
        if nom.upper().endswith(fin):
            nom = nom[: -len(fin)]
    return " ".join(m.lower() if m.lower() in fin_et else m.capitalize() if m.isupper() and len(m) > 3 else m for m in nom.strip(" ,").split())

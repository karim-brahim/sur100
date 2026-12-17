"""Secteurs des sociétés cotées, repérées par le début de leur nom. Classement fait à la main."""
SECTEURS = {
    "Pharmacie": "SANOFI;IPSEN|;ASTRAZENECA;GSK;NOVO NORDISK A;UCB;H. LUNDBECK;ORION;RECORDATI;ALMIRALL;GRIFOLS;VALNEVA;BOIRON;EUROAPI;GUERBET;VIRBAC;VETOQUINOL",
    "Santé et maisons de retraite": "CLARIANE;EMEIS;LNA SANTE;RAMSAY GENERALE",
    "Jeux et casinos": "LA FRANCAISE DES JEUX;GROUPE PARTOUCHE;SOCIETE ANONYME DES BAINS DE MER",
    "Promotion immobilière": "NEXITY;KAUFMAN;HEXAOM",
    "Équipements médicaux": "ESSILORLUXOTTICA;BIOMERIEUX;SARTORIUS;COLOPLAST;DEMANT;GN STORE;AMPLIFON;AMPLITUDE;KONINKLIJKE PHILIPS",
    "Constructeurs automobiles": "RENAULT;STELLANTIS;VOLVO CAR;FERRARI N",
    "Équipementiers automobiles": "VALEO;FORVIA;PLASTIC OMNIUM;OPMOBILITY;COMPAGNIE GENERALE DES ETABLISSEMENTS MICHELIN;PIRELLI;BREMBO;AUTOLIV;NOKIAN;ACTIA",
    "Luxe": "LVMH;KERING;HERMES;MONCLER;BURBERRY;BRUNELLO;PANDORA A",
    "Habillement": "SMCP;INDUSTRIA DE DISE",
    "Beauté et hygiène": "L'OREAL;UNILEVER;RECKITT;ESSITY;INTERPARFUMS",
    "Biens de consommation durables": "SOCIETE BIC;SEB SA",
    "Boissons": "PERNOD;REMY COINTREAU;DIAGEO PLC;HEINEKEN N;CARLSBERG A;ANHEUSER;LAURENT-PERRIER;MARIE BRIZARD",
    "Agroalimentaire": "DANONE;BONDUELLE;ORKLA;DSM;SAVENCIA;FROMAGERIES;LDC",
    "Distribution": "CARREFOUR;CASINO;TESCO;COLRUYT;KESKO;FNAC;KONINKLIJKE AHOLD;MAISONS DU MONDE;ROCHE BOBOIS",
    "Télécoms": "ORANGE;ILIAD;TELEFONICA;TELENOR ASA;TELIA;KONINKLIJKE KPN;VODAFONE;BT GROUP;EUTELSAT",
    "Pétrole et gaz": "TOTALENERGIES;SHELL;BP;ENI;REPSOL;EQUINOR;RUBIS;ETABLISSEMENTS MAUREL",
    "Services pétroliers et gaziers": "VIRIDIEN;GAZTRANSPORT;VALLOUREC",
    "Électricité et gaz": "ENGIE;ENEL;IBERDROLA;ELECTRICITE DE FRANCE",
    "Énergies renouvelables": "ØRSTED A;NEOEN;VOLTALIA",
    "Eau et déchets": "VEOLIA;SUEZ;SECHE;DERICHEBOURG",
    "Chimie et matériaux": "L'AIR LIQUIDE;ARKEMA;SOLVAY;SYENSQO;AKZO;UMICORE;COMPAGNIE DE SAINT;IMERYS;VICAT;VERALLIA;TARKETT;ERAMET",
    "Équipements électriques": "SCHNEIDER;LEGRAND;NEXANS;PRYSMIAN S;NKT;REXEL;MERSEN",
    "Machines et matériel ferroviaire": "ATLAS COPCO;KONE OYJ;ALSTOM",
    "Aéronautique et défense": "SAFRAN;THALES;AIRBUS;LEONARDO;BAE SYSTEMS;SAAB;ROLLS-ROYCE HOLDINGS;LISI;LATECOERE;EXAIL;EXOSENS",
    "Semi-conducteurs et réseaux": "ASML;ASM INTERNATIONAL;BE SEMICONDUCTOR;SOITEC;STMICRO;NOKIA;TELEFONAKTIEBOLAGET;EKINOPS|;LUMIBIRD;VANTIVA;ATEME",
    "Logiciels et cloud": "DASSAULT SYSTEMES;AMADEUS;74SOFTWARE;OVH;PLANISWARE;LINEDATA;CEGEDIM;EQUASENS",
    "Conseil et services informatiques": "CAPGEMINI;ATOS;SOPRA STERIA;WAVESTONE;INDRA;ALTEN;AUBAY;NEURONES;ASSYSTEM|;INFOTEL;SQLI",
    "Paiement et titres-services": "WORLDLINE;EDENRED|",
    "Jeux vidéo": "UBISOFT;NACON",
    "Construction": "VINCI;BOUYGUES;EIFFAGE;SKANSKA;FERROVIAL SE;SPIE SA",
    "Publicité et études": "PUBLICIS;IPSOS;JCDECAUX SE",
    "Information professionnelle": "WOLTERS;RELX",
    "Intérim": "RANDSTAD;GROUPE CRIT",
    "Restauration collective": "SODEXO;ELIOR;CATERING INTERNATIONAL",
    "Services aux entreprises": "TELEPERFORMANCE;BUREAU VERITAS;ELIS;QUADIENT;GL EVENTS",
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

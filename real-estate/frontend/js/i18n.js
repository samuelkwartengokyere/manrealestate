export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'fr', label: 'Français', short: 'FR', flag: '🇫🇷' },
  { code: 'es', label: 'Español', short: 'ES', flag: '🇪🇸' },
  { code: 'de', label: 'Deutsch', short: 'DE', flag: '🇩🇪' },
  { code: 'pt', label: 'Português', short: 'PT', flag: '🇵🇹' },
  { code: 'it', label: 'Italiano', short: 'IT', flag: '🇮🇹' }
];

const dict = {
  en: {
    'nav.home': 'Home', 'nav.properties': 'Properties', 'nav.housing': 'Housing',
    'nav.logistics': 'Logistics', 'nav.about': 'About', 'nav.contact': 'Contact',
    'nav.request': 'Request Housing', 'nav.menu': 'Menu',
    'hero.badge': 'Whitestown, Indiana · Nationwide US Service',
    'hero.title.a': 'Dependable Furnished Housing &',
    'hero.title.b': 'Expedited Business Logistics',
    'hero.lede': 'Manrealestate and Logistics LLC bridges dependable housing and responsive business logistics across the United States. Reach out online or by phone — our team sorts out your placement or urgent freight directly.',
    'hero.cta.properties': 'Browse Properties', 'hero.cta.housing': 'Request Housing', 'hero.cta.logistics': 'Request Logistics Quote',
    'hero.trust.1': 'Move-in ready furnished homes', 'hero.trust.2': 'Insurance & corporate billing friendly', 'hero.trust.3': 'Rapid US vehicles & drivers',
    'search.city': 'City', 'search.type': 'Property Type', 'search.max': 'Max Monthly Budget', 'search.beds': 'Min Bedrooms', 'search.go': 'Search Properties',
    'services.kicker': 'What We Do', 'services.title': 'Two core services, one dependable team.',
    'services.sub': 'Whether you need immediate move-in-ready housing or urgent freight delivery across the United States, reach out through our website and our organization sorts it out end to end.',
    'svc.housing.title': 'Furnished Housing Solutions',
    'svc.housing.desc': 'Affordable and luxury move-in-ready housing tailored for displaced families, accessible to insurance companies, businesses, and individuals.',
    'svc.housing.b1': 'Affordable & luxury turnkey furnished residences',
    'svc.housing.b2': 'Rapid placement for displaced families & insurance ALE claims',
    'svc.housing.b3': 'Flexible stays for corporate teams & individuals',
    'svc.housing.b4': 'Direct owner info, verified access features & utilities ready',
    'svc.housing.cta1': 'Request Housing', 'svc.housing.cta2': 'View Properties',
    'svc.logistics.title': 'Expedited Business Transportation',
    'svc.logistics.desc': 'Rapid, reliable delivery support backed by vehicles and drivers ready whenever urgent freight or logistics needs arise.',
    'svc.logistics.b1': 'Urgent freight & time-critical business deliveries',
    'svc.logistics.b2': 'Ready vehicles and vetted drivers on standby',
    'svc.logistics.b3': 'Direct manual dispatch & transparent hand-priced quotes',
    'svc.logistics.b4': 'Clear milestone updates from pickup to proof of delivery',
    'svc.logistics.cta1': 'Request Freight Quote',
    'who.kicker': 'Who We Serve', 'who.title': 'Built for families, insurers, and businesses across the US.',
    'who.1.t': 'Displaced Families', 'who.1.d': 'Fast, dignified, move-in-ready furnished homes when unexpected displacement happens.',
    'who.2.t': 'Insurance Companies', 'who.2.d': 'Seamless temporary housing coordination for policyholders and claims adjusters.',
    'who.3.t': 'Businesses & Freight', 'who.3.d': 'Executive housing for traveling staff plus rapid, reliable expedited freight transportation.',
    'who.4.t': 'Individuals', 'who.4.d': 'Affordable to luxury turnkey furnished stays with transparent terms and direct support.',
    'featured.kicker': 'Available Portfolio', 'featured.title': 'Featured Furnished Properties', 'featured.all': 'View All Properties',
    'process.kicker': 'How It Works', 'process.title': 'Reach out once. We sort it out for you.',
    'process.sub': 'No complex portals or accounts required. Tell us what you need and our team handles the coordination directly.',
    'step.1.t': 'Submit Your Need', 'step.1.d': 'Fill out a short housing, property enquiry, or expedited freight form — or call us directly.',
    'step.2.t': 'Direct Team Review', 'step.2.d': 'Our specialists at Manrealestate and Logistics LLC match your criteria or price your route.',
    'step.3.t': 'Rapid Coordination', 'step.3.d': 'We arrange furnished move-in keys or dispatch a ready vehicle and driver immediately.',
    'step.4.t': 'Ongoing Support', 'step.4.d': 'Dedicated human communication until your stay or delivery is safely completed.',
    'cta.kicker': 'Ready When You Are', 'cta.title': 'Need move-in-ready housing or urgent transportation?',
    'cta.sub': 'Contact Manrealestate and Logistics LLC today. Our Whitestown, Indiana team coordinates nationwide housing and expedited logistics.',
    'cta.call': 'Call or Text Directly',
    'catalog.kicker': 'Property Portfolio', 'catalog.title': 'Move-in-Ready Furnished Properties',
    'catalog.sub': 'Browse verified affordable and luxury properties. Click any property to view full details, see the owner, text the owner directly, or submit an enquiry.',
    'apply.kicker': 'Furnished Housing Request', 'apply.title': 'Tell us the housing you need.',
    'apply.sub': 'No account needed. Displaced families, insurance companies, businesses, and individuals can submit requirements directly.',
    'transport.kicker': 'Expedited Business Transportation', 'transport.title': 'Request rapid freight or delivery dispatch.',
    'transport.sub': 'Vehicles and drivers ready across the United States whenever urgent freight or business logistics needs arise.',
    'contact.kicker': 'Contact Us', 'contact.title': 'Reach Manrealestate and Logistics LLC',
    'contact.sub': 'Have a housing need, insurance placement, or urgent delivery question? Call, text, WhatsApp, or send us a message below.',
    'foot.services': 'Services', 'foot.company': 'Company',
    'foot.note': 'Manrealestate and Logistics LLC · 5334 Maywood Dr, Whitestown, Indiana 46075 · Nationwide Furnished Housing & Expedited Business Logistics.'
  },
  fr: {
    'nav.home': 'Accueil', 'nav.properties': 'Propriétés', 'nav.housing': 'Logement',
    'nav.logistics': 'Logistique', 'nav.about': 'À propos', 'nav.contact': 'Contact',
    'nav.request': 'Demander', 'nav.menu': 'Menu',
    'hero.badge': 'Whitestown, Indiana · Service aux États-Unis',
    'hero.title.a': 'Logements Meublés Fiables &',
    'hero.title.b': 'Logistique Professionnelle Express',
    'hero.lede': 'Manrealestate and Logistics LLC relie des logements fiables et une logistique réactive partout aux États-Unis. Contactez-nous en ligne ou par téléphone — notre équipe organise directement votre logement ou fret urgent.',
    'hero.cta.properties': 'Voir les propriétés', 'hero.cta.housing': 'Demander un logement', 'hero.cta.logistics': 'Devis logistique',
    'hero.trust.1': 'Logements meublés prêts à vivre', 'hero.trust.2': 'Assurances et entreprises bienvenues', 'hero.trust.3': 'Véhicules et chauffeurs rapides',
    'search.city': 'Ville', 'search.type': 'Type de bien', 'search.max': 'Budget max / mois', 'search.beds': 'Chambres min.', 'search.go': 'Rechercher',
    'services.kicker': 'Nos Services', 'services.title': 'Deux services essentiels, une équipe fiable.',
    'services.sub': 'Logement meublé immédiat ou livraison urgente aux États-Unis : contactez-nous et notre organisation s’occupe de tout.',
    'svc.housing.title': 'Solutions de Logement Meublé',
    'svc.housing.desc': 'Logements abordables et de luxe prêts à emménager pour les familles déplacées, accessibles aux compagnies d’assurance, entreprises et particuliers.',
    'svc.housing.cta1': 'Demander un logement', 'svc.housing.cta2': 'Voir les propriétés',
    'svc.logistics.title': 'Transport Professionnel Express',
    'svc.logistics.desc': 'Support de livraison rapide et fiable assuré par des véhicules et chauffeurs prêts à répondre à tout besoin urgent de fret.',
    'svc.logistics.cta1': 'Demander un devis fret',
    'who.kicker': 'Qui Nous Accompagnons', 'who.title': 'Conçu pour les familles, assureurs et entreprises aux États-Unis.',
    'who.1.t': 'Familles Déplacées', 'who.2.t': 'Compagnies d’Assurance', 'who.3.t': 'Entreprises & Fret', 'who.4.t': 'Particuliers',
    'featured.kicker': 'Portefeuille Disponible', 'featured.title': 'Propriétés Meublées en Vedette', 'featured.all': 'Voir toutes les propriétés',
    'process.kicker': 'Comment Ça Marche', 'process.title': 'Contactez-nous une fois. Nous réglons tout.',
    'cta.kicker': 'Prêts Quand Vous L’êtes', 'cta.title': 'Besoin d’un logement meublé ou d’un transport urgent ?', 'cta.call': 'Appeler ou Envoyer un SMS',
    'catalog.kicker': 'Portefeuille Immobilier', 'catalog.title': 'Propriétés Meublées Prêtes à Emménager',
    'apply.kicker': 'Demande de Logement Meublé', 'apply.title': 'Décrivez le logement dont vous avez besoin.',
    'transport.kicker': 'Transport Professionnel Express', 'transport.title': 'Demander une expédition rapide.',
    'contact.kicker': 'Contactez-Nous', 'contact.title': 'Joindre Manrealestate and Logistics LLC',
    'foot.services': 'Services', 'foot.company': 'Entreprise'
  },
  es: {
    'nav.home': 'Inicio', 'nav.properties': 'Propiedades', 'nav.housing': 'Vivienda',
    'nav.logistics': 'Logística', 'nav.about': 'Nosotros', 'nav.contact': 'Contacto',
    'nav.request': 'Solicitar', 'nav.menu': 'Menú',
    'hero.badge': 'Whitestown, Indiana · Cobertura en EE. UU.',
    'hero.title.a': 'Vivienda Amueblada Confiable y',
    'hero.title.b': 'Logística Empresarial Acelerada',
    'hero.lede': 'Manrealestate and Logistics LLC conecta soluciones de vivienda confiable y logística empresarial ágil en todo Estados Unidos. Contáctenos en línea o por teléfono y nuestro equipo lo resuelve directamente.',
    'hero.cta.properties': 'Ver Propiedades', 'hero.cta.housing': 'Solicitar Vivienda', 'hero.cta.logistics': 'Cotizar Transporte',
    'hero.trust.1': 'Casas amuebladas listas para habitar', 'hero.trust.2': 'Aseguradoras y empresas bienvenidas', 'hero.trust.3': 'Vehículos y conductores listos',
    'search.city': 'Ciudad', 'search.type': 'Tipo', 'search.max': 'Presupuesto máx.', 'search.beds': 'Habitaciones', 'search.go': 'Buscar',
    'services.kicker': 'Nuestros Servicios', 'services.title': 'Dos servicios clave, un equipo confiable.',
    'svc.housing.title': 'Soluciones de Vivienda Amueblada',
    'svc.housing.desc': 'Vivienda asequible y de lujo lista para mudarse para familias desplazadas, accesible para aseguradoras, empresas e individuos.',
    'svc.housing.cta1': 'Solicitar Vivienda', 'svc.housing.cta2': 'Ver Propiedades',
    'svc.logistics.title': 'Transporte Empresarial Acelerado',
    'svc.logistics.desc': 'Soporte de entrega rápido y confiable respaldado por vehículos y conductores listos para cualquier necesidad urgente de carga.',
    'svc.logistics.cta1': 'Solicitar Cotización',
    'who.kicker': 'A Quién Servimos', 'who.title': 'Diseñado para familias, aseguradoras y empresas en EE. UU.',
    'who.1.t': 'Familias Desplazadas', 'who.2.t': 'Aseguradoras', 'who.3.t': 'Empresas y Carga', 'who.4.t': 'Individuos',
    'featured.kicker': 'Portafolio Disponible', 'featured.title': 'Propiedades Amuebladas Destacadas', 'featured.all': 'Ver Todas',
    'process.kicker': 'Cómo Funciona', 'process.title': 'Contáctenos una vez. Nosotros nos encargamos.',
    'cta.kicker': 'Listos Para Ayudarle', 'cta.title': '¿Necesita vivienda amueblada o transporte urgente?', 'cta.call': 'Llamar o Enviar SMS',
    'catalog.kicker': 'Portafolio de Propiedades', 'catalog.title': 'Propiedades Amuebladas Listas Para Mudarse',
    'apply.kicker': 'Solicitud de Vivienda', 'apply.title': 'Cuéntenos qué vivienda necesita.',
    'transport.kicker': 'Transporte Acelerado', 'transport.title': 'Solicite despacho rápido de carga.',
    'contact.kicker': 'Contáctenos', 'contact.title': 'Contacte a Manrealestate and Logistics LLC',
    'foot.services': 'Servicios', 'foot.company': 'Empresa'
  },
  de: {
    'nav.home': 'Start', 'nav.properties': 'Immobilien', 'nav.housing': 'Wohnen',
    'nav.logistics': 'Logistik', 'nav.about': 'Über uns', 'nav.contact': 'Kontakt',
    'nav.request': 'Anfragen', 'nav.menu': 'Menü',
    'hero.badge': 'Whitestown, Indiana · Landesweiter US-Service',
    'hero.title.a': 'Zuverlässiges Möbliertes Wohnen &',
    'hero.title.b': 'Express-Geschäftslogistik',
    'hero.lede': 'Manrealestate and Logistics LLC verbindet verlässliches möbliertes Wohnen und schnelle Geschäftslogistik in den gesamten USA. Kontaktieren Sie uns — unser Team kümmert sich direkt um alles.',
    'hero.cta.properties': 'Immobilien ansehen', 'hero.cta.housing': 'Wohnung anfragen', 'hero.cta.logistics': 'Frachtangebot',
    'hero.trust.1': 'Bezugsfertige möblierte Häuser', 'hero.trust.2': 'Versicherungen & Firmen willkommen', 'hero.trust.3': 'Schnelle US-Fahrzeuge & Fahrer',
    'search.city': 'Stadt', 'search.type': 'Objekttyp', 'search.max': 'Max. Budget', 'search.beds': 'Schlafzimmer', 'search.go': 'Suchen',
    'services.kicker': 'Unsere Leistungen', 'services.title': 'Zwei Kernbereiche, ein starkes Team.',
    'svc.housing.title': 'Möblierte Wohnlösungen',
    'svc.housing.desc': 'Bezahlbare und luxuriöse bezugsfertige Unterkünfte für vertriebene Familien, Versicherungen, Unternehmen und Einzelpersonen.',
    'svc.housing.cta1': 'Wohnung anfragen', 'svc.housing.cta2': 'Immobilien ansehen',
    'svc.logistics.title': 'Express-Geschäftstransport',
    'svc.logistics.desc': 'Schnelle, zuverlässige Lieferung mit einsatzbereiten Fahrzeugen und Fahrern für dringende Fracht- und Logistikanforderungen.',
    'svc.logistics.cta1': 'Transport anfragen',
    'who.kicker': 'Für Wen Wir Arbeiten', 'who.title': 'Für Familien, Versicherer und Unternehmen in den USA.',
    'who.1.t': 'Vertriebene Familien', 'who.2.t': 'Versicherungen', 'who.3.t': 'Unternehmen & Fracht', 'who.4.t': 'Privatpersonen',
    'featured.kicker': 'Verfügbare Objekte', 'featured.title': 'Ausgewählte Möblierte Immobilien', 'featured.all': 'Alle Immobilien',
    'process.kicker': 'So Funktioniert Es', 'process.title': 'Einmal melden. Wir regeln den Rest.',
    'cta.kicker': 'Sofort Einsatzbereit', 'cta.title': 'Möblierte Unterkunft oder Eiltransport benötigt?', 'cta.call': 'Direkt anrufen oder SMS',
    'catalog.kicker': 'Immobilien-Portfolio', 'catalog.title': 'Bezugsfertige Möblierte Immobilien',
    'apply.kicker': 'Wohnungsanfrage', 'apply.title': 'Welche Unterkunft benötigen Sie?',
    'transport.kicker': 'Express-Logistik', 'transport.title': 'Schnellen Frachtversand anfordern.',
    'contact.kicker': 'Kontakt', 'contact.title': 'Manrealestate and Logistics LLC kontaktieren',
    'foot.services': 'Leistungen', 'foot.company': 'Unternehmen'
  },
  pt: {
    'nav.home': 'Início', 'nav.properties': 'Imóveis', 'nav.housing': 'Moradia',
    'nav.logistics': 'Logística', 'nav.about': 'Sobre', 'nav.contact': 'Contato',
    'nav.request': 'Solicitar', 'nav.menu': 'Menu',
    'hero.badge': 'Whitestown, Indiana · Atendimento nos EUA',
    'hero.title.a': 'Moradia Mobiliada Confiável &',
    'hero.title.b': 'Logística Empresarial Expressa',
    'hero.lede': 'A Manrealestate and Logistics LLC une moradia mobiliada confiável e logística ágil em todos os Estados Unidos. Entre em contato e nossa equipe resolve tudo diretamente.',
    'hero.cta.properties': 'Ver Imóveis', 'hero.cta.housing': 'Solicitar Moradia', 'hero.cta.logistics': 'Cotar Transporte',
    'hero.trust.1': 'Imóveis mobiliados prontos para morar', 'hero.trust.2': 'Seguradoras e empresas bem-vindas', 'hero.trust.3': 'Veículos e motoristas prontos nos EUA',
    'search.city': 'Cidade', 'search.type': 'Tipo', 'search.max': 'Orçamento máx.', 'search.beds': 'Quartos', 'search.go': 'Buscar',
    'services.kicker': 'O Que Fazemos', 'services.title': 'Dois serviços essenciais, uma equipe confiável.',
    'svc.housing.title': 'Soluções de Moradia Mobiliada',
    'svc.housing.desc': 'Moradias acessíveis e de luxo prontas para morar, feitas para famílias deslocadas, seguradoras, empresas e indivíduos.',
    'svc.housing.cta1': 'Solicitar Moradia', 'svc.housing.cta2': 'Ver Imóveis',
    'svc.logistics.title': 'Transporte Empresarial Expresso',
    'svc.logistics.desc': 'Entregas rápidas e confiáveis com veículos e motoristas prontos para qualquer demanda urgente de carga.',
    'svc.logistics.cta1': 'Solicitar Cotação',
    'who.kicker': 'Quem Atendemos', 'who.title': 'Feito para famílias, seguradoras e empresas nos EUA.',
    'who.1.t': 'Famílias Deslocadas', 'who.2.t': 'Seguradoras', 'who.3.t': 'Empresas & Cargas', 'who.4.t': 'Indivíduos',
    'featured.kicker': 'Portfólio Disponível', 'featured.title': 'Imóveis Mobiliados em Destaque', 'featured.all': 'Ver Todos',
    'process.kicker': 'Como Funciona', 'process.title': 'Fale conosco uma vez. Nós resolvemos.',
    'cta.kicker': 'Prontos Para Ajudar', 'cta.title': 'Precisa de moradia mobiliada ou transporte urgente?', 'cta.call': 'Ligue ou Envie SMS',
    'catalog.kicker': 'Portfólio de Imóveis', 'catalog.title': 'Imóveis Mobiliados Prontos Para Morar',
    'apply.kicker': 'Solicitação de Moradia', 'apply.title': 'Conte-nos a moradia que você precisa.',
    'transport.kicker': 'Transporte Expresso', 'transport.title': 'Solicite despacho rápido de carga.',
    'contact.kicker': 'Contato', 'contact.title': 'Fale com a Manrealestate and Logistics LLC',
    'foot.services': 'Serviços', 'foot.company': 'Empresa'
  },
  it: {
    'nav.home': 'Home', 'nav.properties': 'Proprietà', 'nav.housing': 'Alloggi',
    'nav.logistics': 'Logistica', 'nav.about': 'Chi siamo', 'nav.contact': 'Contatti',
    'nav.request': 'Richiedi', 'nav.menu': 'Menu',
    'hero.badge': 'Whitestown, Indiana · Servizio negli USA',
    'hero.title.a': 'Alloggi Arredati Affidabili &',
    'hero.title.b': 'Logistica Aziendale Rapida',
    'hero.lede': 'Manrealestate and Logistics LLC collega alloggi affidabili e logistica aziendale reattiva negli Stati Uniti. Contattaci online o telefonicamente — il nostro team gestisce tutto direttamente.',
    'hero.cta.properties': 'Esplora Proprietà', 'hero.cta.housing': 'Richiedi Alloggio', 'hero.cta.logistics': 'Preventivo Trasporto',
    'hero.trust.1': 'Case arredate pronte da vivere', 'hero.trust.2': 'Assicurazioni e aziende benvenute', 'hero.trust.3': 'Veicoli e autisti pronti negli USA',
    'search.city': 'Città', 'search.type': 'Tipologia', 'search.max': 'Budget max', 'search.beds': 'Camere', 'search.go': 'Cerca',
    'services.kicker': 'Cosa Facciamo', 'services.title': 'Due servizi chiave, un team affidabile.',
    'svc.housing.title': 'Soluzioni di Alloggio Arredato',
    'svc.housing.desc': 'Alloggi accessibili e di lusso pronti per l’ingresso, pensati per famiglie sfollate, assicurazioni, aziende e privati.',
    'svc.housing.cta1': 'Richiedi Alloggio', 'svc.housing.cta2': 'Vedi Proprietà',
    'svc.logistics.title': 'Trasporto Aziendale Rapido',
    'svc.logistics.desc': 'Supporto consegne rapido e affidabile con veicoli e autisti pronti per ogni esigenza urgente di trasporto.',
    'svc.logistics.cta1': 'Richiedi Preventivo',
    'who.kicker': 'Chi Serviamo', 'who.title': 'Pensato per famiglie, assicurazioni e aziende negli USA.',
    'who.1.t': 'Famiglie Sfollate', 'who.2.t': 'Assicurazioni', 'who.3.t': 'Aziende & Merci', 'who.4.t': 'Privati',
    'featured.kicker': 'Portfolio Disponibile', 'featured.title': 'Proprietà Arredate in Evidenza', 'featured.all': 'Vedi Tutte',
    'process.kicker': 'Come Funziona', 'process.title': 'Contattaci una volta. Ci pensiamo noi.',
    'cta.kicker': 'Pronti Quando Serve', 'cta.title': 'Hai bisogno di un alloggio arredato o trasporto urgente?', 'cta.call': 'Chiama o Invia SMS',
    'catalog.kicker': 'Portfolio Immobiliare', 'catalog.title': 'Proprietà Arredate Pronte da Vivere',
    'apply.kicker': 'Richiesta Alloggio', 'apply.title': 'Raccontaci di quale alloggio hai bisogno.',
    'transport.kicker': 'Logistica Rapida', 'transport.title': 'Richiedi spedizione urgente.',
    'contact.kicker': 'Contattaci', 'contact.title': 'Contatta Manrealestate and Logistics LLC',
    'foot.services': 'Servizi', 'foot.company': 'Azienda'
  }
};

export function lang() {
  const saved = localStorage.getItem('ih-lang') || 'en';
  return dict[saved] ? saved : 'en';
}

export function currentLanguageMeta() {
  const code = lang();
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

export function t(key) {
  const current = lang();
  return dict[current]?.[key] || dict.en[key] || null;
}

export function applyI18n(root = document) {
  const current = lang();
  const meta = currentLanguageMeta();
  document.documentElement.lang = current;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const value = t(el.dataset.i18n);
    if (value) el.textContent = value;
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const value = t(el.dataset.i18nPlaceholder);
    if (value) el.setAttribute('placeholder', value);
  });
  document.querySelectorAll('[data-lang-current]').forEach((el) => {
    el.innerHTML = `<span class="flag-ico">${meta.flag}</span><span>${el.dataset.compact === '1' ? meta.short : meta.label}</span>`;
  });
  document.querySelectorAll('[data-lang-opt]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.langOpt === current);
  });
}

export function setLang(next) {
  const target = dict[next] ? next : 'en';
  localStorage.setItem('ih-lang', target);
  applyI18n(document);
  window.dispatchEvent(new CustomEvent('mrl:lang', { detail: target }));
}

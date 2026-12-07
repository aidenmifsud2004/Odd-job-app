/**
 * Fictional demo content. Every person here is invented and clearly labelled
 * "Demo" in the app. Avatars are initials — no real photographs are used.
 *
 * This file is the single source of truth for demo people: the Supabase seed
 * (supabase/seed.sql) is generated from it by `npm run gen:seed`.
 */

export interface DemoPerson {
  id: string;
  name: string;
  locality: string;
  bio: string;
  skills: string[];
  businessName?: string;
  businessInfo?: string;
  qualifications: { title: string; issuer: string | null; year: number | null }[];
  portfolio: { photo: string; title: string; description: string | null }[];
  seedCompletedJobs: number;
  /** Categories this person is a good fit for as a worker. */
  workerCategories: string[];
  /** True if this person mainly posts jobs (used as a demo customer). */
  customer: boolean;
  reviewsReceived: { from: number; role: 'customer_to_worker' | 'worker_to_customer'; rating: number; body: string; jobTitle: string; daysAgo: number }[];
}

const id = (n: number) => `d0000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
export const demoId = id;

export const DEMO_PEOPLE: DemoPerson[] = [
  {
    id: id(1),
    name: 'Luke Camilleri',
    locality: 'Birkirkara',
    bio: 'Handy, punctual and careful with your things. I assemble flat-pack furniture most weekends and own a full tool kit.',
    skills: ['Furniture assembly', 'Lifting', 'Basic repairs', 'Own tools'],
    qualifications: [{ title: 'Manual handling course', issuer: 'Self-declared', year: 2023 }],
    portfolio: [
      { photo: 'demo://portfolio/wardrobe', title: 'Wardrobe assembly', description: 'Two-door wardrobe built and anchored to the wall.' },
      { photo: 'demo://portfolio/desk', title: 'Standing desk', description: null },
    ],
    seedCompletedJobs: 23,
    workerCategories: ['assembly', 'moving', 'organisation', 'errands', 'other'],
    customer: false,
    reviewsReceived: [
      { from: 5, role: 'customer_to_worker', rating: 5, body: 'Built our wardrobe in under an hour and tidied up afterwards. Brilliant.', jobTitle: 'Assemble a wardrobe', daysAgo: 12 },
      { from: 8, role: 'customer_to_worker', rating: 5, body: 'Friendly and quick. Would book again.', jobTitle: 'Help move a sofa', daysAgo: 40 },
      { from: 7, role: 'customer_to_worker', rating: 4, body: 'Good work, arrived ten minutes late but let me know in advance.', jobTitle: 'Put up shelves', daysAgo: 75 },
    ],
  },
  {
    id: id(2),
    name: 'Maria Vella',
    locality: 'Sliema',
    bio: 'Graphic designer by training. I enjoy quick creative projects: menus, logos, social posts and posters.',
    skills: ['Logo design', 'Menus', 'Canva', 'Adobe Illustrator', 'Branding'],
    qualifications: [{ title: 'Diploma in Graphic Design', issuer: 'MCAST (self-declared)', year: 2021 }],
    portfolio: [
      { photo: 'demo://portfolio/menu', title: 'Café menu', description: 'Two-page menu with a seasonal specials insert.' },
      { photo: 'demo://portfolio/logo', title: 'Bakery logo', description: 'Simple wordmark and icon for a local bakery.' },
    ],
    seedCompletedJobs: 31,
    workerCategories: ['creative', 'digital', 'photography', 'events'],
    customer: false,
    reviewsReceived: [
      { from: 9, role: 'customer_to_worker', rating: 5, body: 'Our new menu looks fantastic. Maria listened carefully to what we wanted.', jobTitle: 'Design a restaurant menu', daysAgo: 9 },
      { from: 6, role: 'customer_to_worker', rating: 5, body: 'Three logo options in two days. Very professional.', jobTitle: 'Create a simple logo', daysAgo: 33 },
    ],
  },
  {
    id: id(3),
    name: 'Daniel Borg',
    locality: 'Mosta',
    bio: 'Computer science student who builds PCs for fun. Happy to help with setups, upgrades and troubleshooting.',
    skills: ['PC building', 'Windows setup', 'Wi-Fi troubleshooting', 'Gaming'],
    qualifications: [],
    portfolio: [{ photo: 'demo://portfolio/pc', title: 'Compact gaming PC', description: 'Small-form-factor build with tidy cable management.' }],
    seedCompletedJobs: 9,
    workerCategories: ['technology', 'gaming', 'digital'],
    customer: false,
    reviewsReceived: [
      { from: 10, role: 'customer_to_worker', rating: 5, body: 'Explained everything as he went. My PC runs perfectly.', jobTitle: 'Help build a gaming PC', daysAgo: 18 },
      { from: 5, role: 'customer_to_worker', rating: 4, body: 'Sorted our Wi-Fi dead spot. Nice lad.', jobTitle: 'Fix home Wi-Fi', daysAgo: 52 },
    ],
  },
  {
    id: id(4),
    name: 'Sarah Galea',
    locality: 'Naxxar',
    bio: 'Organised, calm and good with spreadsheets. I help people declutter, plan and get admin done.',
    skills: ['Excel', 'Google Sheets', 'Decluttering', 'Event planning'],
    qualifications: [{ title: 'Microsoft Office Specialist: Excel', issuer: 'Self-declared', year: 2022 }],
    portfolio: [],
    seedCompletedJobs: 17,
    workerCategories: ['organisation', 'digital', 'events', 'errands'],
    customer: false,
    reviewsReceived: [
      { from: 9, role: 'customer_to_worker', rating: 5, body: 'Built us a stock spreadsheet that the whole team now uses.', jobTitle: 'Create an inventory spreadsheet', daysAgo: 21 },
    ],
  },
  {
    id: id(5),
    name: 'Matthew Zammit',
    locality: 'Żebbuġ',
    bio: 'Strong, reliable and own a small van for local moves. Weekends and evenings.',
    skills: ['Moving', 'Heavy lifting', 'Garden clearance', 'Small van'],
    qualifications: [],
    portfolio: [{ photo: 'demo://portfolio/garden', title: 'Garden clear-out', description: 'Cleared and swept a terrace garden in Żebbuġ.' }],
    seedCompletedJobs: 14,
    workerCategories: ['moving', 'gardening', 'errands', 'events', 'other'],
    customer: true,
    reviewsReceived: [
      { from: 1, role: 'worker_to_customer', rating: 5, body: 'Clear instructions and paid promptly.', jobTitle: 'Assemble a wardrobe', daysAgo: 12 },
      { from: 8, role: 'customer_to_worker', rating: 4, body: 'Moved everything safely. Good communication.', jobTitle: 'Help move boxes', daysAgo: 60 },
    ],
  },
  {
    id: id(6),
    name: 'Elena Farrugia',
    locality: 'St Julian’s',
    bio: 'Amateur photographer with a good eye for product shots and small events.',
    skills: ['Product photography', 'Lightroom', 'Event photos'],
    qualifications: [{ title: 'Photography short course', issuer: 'Self-declared', year: 2020 }],
    portfolio: [{ photo: 'demo://portfolio/product', title: 'Jewellery product shots', description: 'Clean white-background shots for an online shop.' }],
    seedCompletedJobs: 12,
    workerCategories: ['photography', 'creative', 'events'],
    customer: true,
    reviewsReceived: [
      { from: 2, role: 'worker_to_customer', rating: 5, body: 'Lovely to work with and very clear brief.', jobTitle: 'Create a simple logo', daysAgo: 33 },
    ],
  },
  {
    id: id(7),
    name: 'Karl Grech',
    locality: 'Żabbar',
    bio: 'Retired, active and always happy to help with errands, gardening and small jobs around the house.',
    skills: ['Gardening', 'Errands', 'Painting'],
    qualifications: [],
    portfolio: [],
    seedCompletedJobs: 6,
    workerCategories: ['gardening', 'errands', 'other'],
    customer: true,
    reviewsReceived: [
      { from: 1, role: 'worker_to_customer', rating: 5, body: 'Very kind and had everything ready for me.', jobTitle: 'Put up shelves', daysAgo: 75 },
    ],
  },
  {
    id: id(8),
    name: 'Nicole Spiteri',
    locality: 'Gżira',
    bio: 'Busy nurse who posts the odd job when life gets hectic.',
    skills: [],
    qualifications: [],
    portfolio: [],
    seedCompletedJobs: 0,
    workerCategories: [],
    customer: true,
    reviewsReceived: [
      { from: 1, role: 'worker_to_customer', rating: 5, body: 'Friendly and easy to deal with.', jobTitle: 'Help move a sofa', daysAgo: 40 },
      { from: 5, role: 'worker_to_customer', rating: 4, body: 'Good communication throughout.', jobTitle: 'Help move boxes', daysAgo: 60 },
    ],
  },
  {
    id: id(9),
    name: 'Julia Micallef',
    locality: 'Valletta',
    bio: 'I run a small café in Valletta and often need help with menus, events and admin.',
    skills: [],
    businessName: 'Kafè Lumi',
    businessInfo: 'Independent café and brunch spot in Valletta.',
    qualifications: [],
    portfolio: [],
    seedCompletedJobs: 0,
    workerCategories: [],
    customer: true,
    reviewsReceived: [
      { from: 2, role: 'worker_to_customer', rating: 5, body: 'Great brief and quick feedback. A pleasure.', jobTitle: 'Design a restaurant menu', daysAgo: 9 },
      { from: 4, role: 'worker_to_customer', rating: 5, body: 'Organised and respectful of my time.', jobTitle: 'Create an inventory spreadsheet', daysAgo: 21 },
    ],
  },
  {
    id: id(10),
    name: 'Ryan Attard',
    locality: 'San Ġwann',
    bio: 'Software tester and board-game fan. I post jobs when I need an extra pair of hands.',
    skills: ['Board games', 'Video editing'],
    qualifications: [],
    portfolio: [],
    seedCompletedJobs: 2,
    workerCategories: ['gaming', 'digital'],
    customer: true,
    reviewsReceived: [
      { from: 3, role: 'worker_to_customer', rating: 5, body: 'Had all the parts ready. Easy job.', jobTitle: 'Help build a gaming PC', daysAgo: 18 },
    ],
  },
];

export const DEMO_WORKERS = DEMO_PEOPLE.filter((p) => p.workerCategories.length > 0);
export const DEMO_CUSTOMERS = DEMO_PEOPLE.filter((p) => p.customer);

export interface DemoJobTemplate {
  title: string;
  categoryId: string;
  description: string;
  priceEuros: number[];
  pricing: 'fixed' | 'negotiable';
  durationMinutes: number;
  mode: 'in_person' | 'remote';
  schedule: 'asap' | 'scheduled' | 'flexible';
  /** Explanation a worker might give for asking more. */
  higherReason: string;
  /** Explanation a worker might give for asking less / an alternative. */
  lowerReason: string;
  /** Bundled illustration shown as the job's photo (assets/stock/<photo>.jpg). */
  photo: string;
}

export const DEMO_JOB_TEMPLATES: DemoJobTemplate[] = [
  {
    title: 'Help assemble a desk',
    categoryId: 'assembly',
    description: 'I have a flat-pack desk (about 140 cm wide) that needs assembling in a home office. All parts and instructions are here. Should be fairly straightforward for someone with a drill.',
    priceEuros: [30, 35],
    pricing: 'fixed',
    durationMinutes: 60,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I can bring my own drill and complete the assembly quickly.',
    lowerReason: 'It is close to me, so I can do it for a little less.',
    photo: 'assembly-flatpack',
  },
  {
    title: 'Help move furniture',
    categoryId: 'moving',
    description: 'Moving a sofa, a bed frame and about ten boxes from a second-floor flat to a ground-floor flat two streets away. There is a lift for part of it.',
    priceEuros: [45, 50],
    pricing: 'negotiable',
    durationMinutes: 120,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'I can bring a second person and moving straps so it is done safely and faster.',
    lowerReason: 'I can do it on my own for slightly less if the boxes are already packed.',
    photo: 'moving-boxes',
  },
  {
    title: 'Design a restaurant menu',
    categoryId: 'creative',
    description: 'Looking for someone to design a clean, modern A4 menu for a small restaurant. I will provide the text and our logo. Print-ready PDF needed.',
    priceEuros: [60, 70],
    pricing: 'negotiable',
    durationMinutes: 180,
    mode: 'remote',
    schedule: 'flexible',
    higherReason: 'I will include two design options and a print-ready version for both A4 and A5.',
    lowerReason: 'I can reuse a clean template I already have and deliver within a day.',
    photo: 'creative-easel',
  },
  {
    title: 'Build a gaming PC',
    categoryId: 'technology',
    description: 'I have bought all the parts for a gaming PC and would like help putting it together and installing Windows and drivers. I would love to learn as we go.',
    priceEuros: [50, 60],
    pricing: 'negotiable',
    durationMinutes: 180,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'I will also tidy the cables properly and run stress tests so everything is stable.',
    lowerReason: 'If the motherboard is already in the case, I can do it for a bit less.',
    photo: 'gaming-pc',
  },
  {
    title: 'Organise my garage',
    categoryId: 'organisation',
    description: 'Garage full of boxes, tools and old furniture. Need help sorting things into keep, donate and recycle piles, and setting up some shelving that is already here.',
    priceEuros: [40, 55],
    pricing: 'negotiable',
    durationMinutes: 240,
    mode: 'in_person',
    schedule: 'flexible',
    higherReason: 'I can also take the donate pile to a charity shop on my way home.',
    lowerReason: 'I can do a first sort in less time if you are around to decide what to keep.',
    photo: 'organisation-garage',
  },
  {
    title: 'Create a budget spreadsheet',
    categoryId: 'digital',
    description: 'I would like a simple monthly household budget spreadsheet in Google Sheets with categories, totals and a small chart.',
    priceEuros: [25, 30],
    pricing: 'fixed',
    durationMinutes: 90,
    mode: 'remote',
    schedule: 'flexible',
    higherReason: 'I can add automatic monthly summaries and a short video showing how to use it.',
    lowerReason: 'I have a template I can adapt quickly.',
    photo: 'digital-spreadsheet',
  },
  {
    title: 'Product photos for an online shop',
    categoryId: 'photography',
    description: 'I make handmade candles and need clean photos of 12 products on a plain background for my online shop. I can bring the products to you or you can come to me.',
    priceEuros: [60, 80],
    pricing: 'negotiable',
    durationMinutes: 120,
    mode: 'in_person',
    schedule: 'flexible',
    higherReason: 'I will bring a light box and edit every photo for your shop.',
    lowerReason: 'If we shoot all products in one setup I can do it for less.',
    photo: 'photography-camera',
  },
  {
    title: 'Pick up a parcel from the post office',
    categoryId: 'errands',
    description: 'I have a parcel waiting at the post office and cannot get there during opening hours. I will provide the slip and ID authorisation. Drop it at my flat afterwards.',
    priceEuros: [12, 15],
    pricing: 'fixed',
    durationMinutes: 45,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I can go right away and drop it off within the hour.',
    lowerReason: 'I pass by the post office anyway.',
    photo: 'errands-parcel',
  },
  {
    title: 'Help set up a birthday party',
    categoryId: 'events',
    description: 'Need a hand decorating a garden for a small birthday party: balloons, lights, tables and chairs. Everything is bought already.',
    priceEuros: [35, 40],
    pricing: 'negotiable',
    durationMinutes: 150,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'I can stay an extra hour afterwards to help pack everything away.',
    lowerReason: 'If the decorations are ready to go I can be quicker.',
    photo: 'events-party',
  },
  {
    title: 'Trim hedges and tidy the garden',
    categoryId: 'gardening',
    description: 'Small front garden with hedges that need trimming and a general tidy-up. Garden waste bags and a hedge trimmer are available.',
    priceEuros: [30, 40],
    pricing: 'fixed',
    durationMinutes: 120,
    mode: 'in_person',
    schedule: 'flexible',
    higherReason: 'I can take the garden waste away with me.',
    lowerReason: 'I live nearby and can fit it in after work.',
    photo: 'gardening-hedge',
  },
  {
    title: 'Teach me to set up a board game club',
    categoryId: 'gaming',
    description: 'Starting a small board game evening at a local club. Looking for someone experienced to suggest games, explain rules and help run the first session.',
    priceEuros: [40, 45],
    pricing: 'negotiable',
    durationMinutes: 180,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'I can bring five of my own games so people can try a good mix.',
    lowerReason: 'I am happy to do it for a little less as I enjoy running game nights.',
    photo: 'gaming-controller',
  },
  {
    title: 'Design a simple logo',
    categoryId: 'creative',
    description: 'New dog-walking business needs a simple, friendly logo. Two or three concepts, then one round of changes. Remote is perfect.',
    priceEuros: [50, 60],
    pricing: 'negotiable',
    durationMinutes: 240,
    mode: 'remote',
    schedule: 'flexible',
    higherReason: 'I will also provide social media versions and a one-page brand sheet.',
    lowerReason: 'I can deliver two concepts instead of three for a lower price.',
    photo: 'creative-design',
  },
  {
    title: 'Mount a TV bracket',
    categoryId: 'other',
    description: 'Need help mounting a 55-inch TV bracket on a solid wall. Bracket and screws are here. No electrical work required — the socket is already in place.',
    priceEuros: [30, 35],
    pricing: 'fixed',
    durationMinutes: 60,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I have a laser level and the right masonry bits.',
    lowerReason: 'It is a quick job for me.',
    photo: 'technology-tv',
  },
  {
    title: 'Set up a new laptop',
    categoryId: 'technology',
    description: 'Just bought a new laptop. Need help transferring files from my old one, setting up email and installing a printer.',
    priceEuros: [30, 40],
    pricing: 'negotiable',
    durationMinutes: 90,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I will also set up automatic backups so you do not lose anything.',
    lowerReason: 'If the old laptop is already backed up it will be quicker.',
    photo: 'technology-laptop',
  },
  {
    title: 'Help load a removal van',
    categoryId: 'moving',
    description: 'Loading boxes, a mattress and a small sofa into a rented van outside my flat. Ground floor, easy access. Gloves provided.',
    priceEuros: [35, 40],
    pricing: 'fixed',
    durationMinutes: 90,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'I can bring moving straps and a trolley to save time.',
    lowerReason: 'I live nearby so travel is no issue.',
    photo: 'moving-van',
  },
  {
    title: 'Assemble a two-door wardrobe',
    categoryId: 'assembly',
    description: 'Flat-pack wardrobe still in its boxes in the bedroom. It needs assembling and fixing to the wall with the brackets provided.',
    priceEuros: [40, 45, 50],
    pricing: 'negotiable',
    durationMinutes: 150,
    mode: 'in_person',
    schedule: 'flexible',
    higherReason: 'Wardrobes take two people to stand up safely — I can bring a friend.',
    lowerReason: 'I have built this exact model before, so it will be quick.',
    photo: 'assembly-wardrobe',
  },
  {
    title: 'Collect groceries and drop them off',
    categoryId: 'errands',
    description: 'A short shopping list from the supermarket in town, dropped off at my door. I will pay for the shopping separately when you arrive.',
    priceEuros: [12, 15],
    pricing: 'fixed',
    durationMinutes: 45,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I can go to the bigger supermarket for everything on the list.',
    lowerReason: 'I pass that supermarket anyway.',
    photo: 'errands-groceries',
  },
  {
    title: 'Set up tables for a garden dinner',
    categoryId: 'events',
    description: 'Carrying and arranging three tables and twelve chairs in the garden, plus hanging some string lights. Everything is already on site.',
    priceEuros: [30, 35],
    pricing: 'negotiable',
    durationMinutes: 120,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'I will also help pack everything away the next morning.',
    lowerReason: 'If the lights are already tested it will be quicker.',
    photo: 'events-table',
  },
  {
    title: 'Photograph my seaside café',
    categoryId: 'photography',
    description: 'Twenty bright photos of the café, the terrace and a few dishes for our social media. Edited and delivered online.',
    priceEuros: [60, 70, 80],
    pricing: 'negotiable',
    durationMinutes: 120,
    mode: 'in_person',
    schedule: 'flexible',
    higherReason: 'Golden-hour shots on the terrace need a second short visit.',
    lowerReason: 'I can do fewer, carefully chosen shots for a lower price.',
    photo: 'photography-shoot',
  },
  {
    title: 'Sort and label my bookshelf and pantry',
    categoryId: 'organisation',
    description: 'Help me sort a large bookshelf and a small pantry into labelled boxes and jars. Labels and boxes already bought.',
    priceEuros: [25, 30],
    pricing: 'fixed',
    durationMinutes: 120,
    mode: 'in_person',
    schedule: 'flexible',
    higherReason: 'I can bring a label printer for a neater finish.',
    lowerReason: 'It is a fun job for me.',
    photo: 'organisation-shelves',
  },
  {
    title: 'Repot my balcony plants',
    categoryId: 'gardening',
    description: 'About eight plants on a balcony need repotting into bigger pots. Compost and pots are ready; I just need a careful pair of hands.',
    priceEuros: [20, 25],
    pricing: 'fixed',
    durationMinutes: 60,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I can bring extra compost and a ground sheet to keep things tidy.',
    lowerReason: 'Small job, happy to do it for less.',
    photo: 'gardening-pots',
  },
  {
    title: 'Fix a squeaky door and loose handles',
    categoryId: 'other',
    description: 'Two squeaky interior doors and four loose kitchen cupboard handles. Simple tightening and oiling — no electrics or plumbing.',
    priceEuros: [20, 25],
    pricing: 'negotiable',
    durationMinutes: 45,
    mode: 'in_person',
    schedule: 'asap',
    higherReason: 'I will bring replacement screws in case any are stripped.',
    lowerReason: 'Quick job with my own screwdriver set.',
    photo: 'other-toolbox',
  },
  {
    title: 'Wait in for a furniture delivery',
    categoryId: 'errands',
    description: 'A sofa is being delivered between 09:00 and 13:00 and I am at work. Wait in, let the drivers in and check it arrives undamaged.',
    priceEuros: [25, 30],
    pricing: 'fixed',
    durationMinutes: 240,
    mode: 'in_person',
    schedule: 'scheduled',
    higherReason: 'Long waiting window — I can also help place the sofa.',
    lowerReason: 'I can work on my laptop while I wait.',
    photo: 'other-door',
  },
  {
    title: 'Set up Instagram for my small shop',
    categoryId: 'digital',
    description: 'Create a business Instagram account, write the bio, set up highlights and plan the first nine posts. Done remotely.',
    priceEuros: [40, 50],
    pricing: 'negotiable',
    durationMinutes: 180,
    mode: 'remote',
    schedule: 'flexible',
    higherReason: 'I will also design simple templates you can reuse.',
    lowerReason: 'If you already have photos ready it will be quicker.',
    photo: 'digital-phone',
  },
];

/** Short, friendly applicant notes used for "accept the advertised amount" applications. */
export const ACCEPT_NOTES = [
  'Happy to help with this at the advertised price.',
  'Sounds good — available at the time you need.',
  'I have done similar jobs before and can help.',
];

export const WORKER_GREETINGS = [
  'Hi! Thanks for booking me. I’m looking forward to it — let me know if there’s anything I should bring.',
  'Hello, thanks for choosing me. I’ll be on time — is there parking nearby?',
  'Hi there! Booking received. Feel free to message me any details before we start.',
];

export const CUSTOMER_GREETINGS = [
  'Hi! Thanks for applying — you’re booked. The address is now visible in the booking.',
  'Hello, great to have you on board. Let me know if you have any questions before the job.',
];

export const DEMO_REPLIES: { match: RegExp; reply: string }[] = [
  { match: /(park|parking)/i, reply: 'There’s usually space on the street just outside.' },
  { match: /(time|when|arrive|late|early)/i, reply: 'That timing works for me. I’ll message if anything changes.' },
  { match: /(bring|tools?|need)/i, reply: 'No need to bring anything special — just yourself is fine.' },
  { match: /(thank|thanks|cheers|grazzi)/i, reply: 'You’re welcome! 😊' },
  { match: /(done|finished|complete)/i, reply: 'Great, thank you! I’ll take a look.' },
  { match: /\?$/, reply: 'Good question — yes, that should be fine.' },
];

export const DEFAULT_REPLY = 'Sounds good, thanks for letting me know.';

export const REVIEW_LINES_FOR_WORKER = [
  'Great communication and the job was done exactly as described. Recommended.',
  'Quick, friendly and careful. Would happily book again.',
  'Did a lovely job. Thank you!',
];
export const REVIEW_LINES_FOR_CUSTOMER = [
  'Clear instructions and easy to work with.',
  'Friendly customer, everything was ready when I arrived.',
  'Great brief and quick to respond. Thanks!',
];

/**
 * Quick tags for the seeded (fictional) review history, chosen deterministically
 * so the local demo and the shared beta seed match. Every demo person's first
 * review carries "would hire/work again" so highlights can appear on profiles.
 */
export function demoSeedReviewTags(role: 'customer_to_worker' | 'worker_to_customer', rating: number, index: number): string[] {
  if (rating < 4) return [];
  const pos = (role === 'customer_to_worker'
    ? ['would_hire_again', 'friendly', 'excellent_quality', 'on_time', 'efficient', 'great_communication']
    : ['would_work_again', 'clear_instructions', 'friendly', 'good_communication']);
  return [pos[0], pos[1 + (index % (pos.length - 1))]];
}

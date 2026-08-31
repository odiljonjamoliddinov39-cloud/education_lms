export const students = [
  { name: 'Elena Rostova', init: 'ER', tint: 1, group: 'Satellite Comms', level: 'L1', status: 'paid', amt: 0, due: 'Paid Nov 1', parent: 'Marta Rostova' },
  { name: 'Kwame Boateng', init: 'KB', tint: 2, group: 'Orbital Mechanics', level: 'L2', status: 'pending', amt: 180, due: 'Nov 5', parent: 'Ama Boateng' },
  { name: 'Yuki Tanaka', init: 'YT', tint: 3, group: 'Propulsion Systems', level: 'L3', status: 'overdue', amt: 240, due: 'was Oct 20', parent: 'Haruto Tanaka' },
  { name: 'Sofia Marín', init: 'SM', tint: 4, group: 'Mission Design', level: 'L3', status: 'paid', amt: 0, due: 'Paid Oct 28', parent: 'Diego Marín' },
  { name: 'Noah Whitfield', init: 'NW', tint: 1, group: 'Astrodynamics', level: 'L2', status: 'pending', amt: 180, due: 'Nov 8', parent: 'Claire Whitfield' },
  { name: 'Priya Nair', init: 'PN', tint: 2, group: 'Orbital Mechanics', level: 'L2', status: 'overdue', amt: 180, due: 'was Oct 15', parent: 'Rajesh Nair' },
  { name: 'Lucas Ferreira', init: 'LF', tint: 3, group: 'Satellite Comms', level: 'L1', status: 'paid', amt: 0, due: 'Paid Nov 1', parent: 'Ana Ferreira' },
  { name: 'Zainab Idris', init: 'ZI', tint: 4, group: 'Propulsion Systems', level: 'L3', status: 'pending', amt: 240, due: 'Nov 10', parent: 'Amina Idris' },
  { name: 'Ethan Brooks', init: 'EB', tint: 1, group: 'Mission Design', level: 'L3', status: 'paid', amt: 0, due: 'Paid Oct 30', parent: 'Karen Brooks' },
];

export const parents = [
  { student: 'Elena Rostova', tint: 1, init: 'ER', parent: 'Marta Rostova', rel: 'Mother', phone: '+1 555-0114', email: 'marta.r@mail.com', last: 'Oct 30' },
  { student: 'Kwame Boateng', tint: 2, init: 'KB', parent: 'Ama Boateng', rel: 'Mother', phone: '+1 555-0128', email: 'ama.b@mail.com', last: 'Oct 22' },
  { student: 'Yuki Tanaka', tint: 3, init: 'YT', parent: 'Haruto Tanaka', rel: 'Father', phone: '+1 555-0142', email: 'haruto.t@mail.com', last: 'Sep 30' },
  { student: 'Sofia Marín', tint: 4, init: 'SM', parent: 'Diego Marín', rel: 'Father', phone: '+1 555-0157', email: 'diego.m@mail.com', last: 'Oct 28' },
  { student: 'Noah Whitfield', tint: 1, init: 'NW', parent: 'Claire Whitfield', rel: 'Mother', phone: '+1 555-0163', email: 'claire.w@mail.com', last: 'Oct 12' },
  { student: 'Priya Nair', tint: 2, init: 'PN', parent: 'Rajesh Nair', rel: 'Father', phone: '+1 555-0179', email: 'rajesh.n@mail.com', last: 'Sep 28' },
  { student: 'Lucas Ferreira', tint: 3, init: 'LF', parent: 'Ana Ferreira', rel: 'Mother', phone: '+1 555-0185', email: 'ana.f@mail.com', last: 'Nov 1' },
  { student: 'Zainab Idris', tint: 4, init: 'ZI', parent: 'Amina Idris', rel: 'Mother', phone: '+1 555-0191', email: 'amina.i@mail.com', last: 'Oct 19' },
];

export const groups = [
  { name: 'Orbital Mechanics', level: 'Level 2', instructor: 'Dr. Aris Thorne', count: 14, tints: [1, 2, 3, 4], sessions: [['Mon', '16:00–17:30', 'Room B2'], ['Thu', '16:00–17:30', 'Room B2']] },
  { name: 'Propulsion Systems', level: 'Level 3', instructor: 'Prof. Sarah Vance', count: 11, tints: [2, 3, 4, 1], sessions: [['Tue', '17:00–18:30', 'Room A1'], ['Fri', '17:00–18:30', 'Room A1']] },
  { name: 'Satellite Comms', level: 'Level 1', instructor: 'Elena Vostrikova', count: 18, tints: [3, 4, 1, 2], sessions: [['Mon', '14:00–15:30', 'Room C3'], ['Wed', '14:00–15:30', 'Room C3']] },
  { name: 'Mission Design', level: 'Level 3', instructor: 'Dr. Marcus Webb', count: 9, tints: [4, 1, 2, 3], sessions: [['Wed', '16:30–18:00', 'Room A2'], ['Sat', '10:00–11:30', 'Room A2']] },
  { name: 'Astrodynamics', level: 'Level 2', instructor: 'Dr. Aris Thorne', count: 12, tints: [1, 3, 2, 4], sessions: [['Tue', '15:00–16:30', 'Room B1'], ['Thu', '15:00–16:30', 'Room B1']] },
  { name: 'Rocket Structures', level: 'Level 1', instructor: 'Prof. Sarah Vance', count: 16, tints: [2, 4, 3, 1], sessions: [['Mon', '10:00–11:30', 'Room C1'], ['Thu', '10:00–11:30', 'Room C1']] },
];

export const lessons = [
  { date: 'Nov 3', topic: 'Link Budget Basics', group: 'Satellite Comms', mats: ['pdf', 'video'], status: 'published' },
  { date: 'Nov 4', topic: 'Hohmann Transfer Orbits', group: 'Orbital Mechanics', mats: ['slides', 'pdf'], status: 'published' },
  { date: 'Nov 5', topic: 'Ion Thruster Fundamentals', group: 'Propulsion Systems', mats: ['pdf'], status: 'published' },
  { date: 'Nov 6', topic: 'Trade Study Methodology', group: 'Mission Design', mats: ['pdf'], status: 'published' },
  { date: 'Nov 7', topic: 'Two-Body Problem', group: 'Astrodynamics', mats: ['video'], status: 'published' },
  { date: 'Nov 10', topic: 'Antenna Patterns', group: 'Satellite Comms', mats: ['slides'], status: 'draft' },
  { date: 'Nov 11', topic: 'Orbital Perturbations', group: 'Orbital Mechanics', mats: ['video'], status: 'draft' },
  { date: 'Nov 12', topic: 'Specific Impulse Calculations', group: 'Propulsion Systems', mats: ['slides', 'pdf'], status: 'published' },
];

export const homework = [
  { title: 'Hohmann Transfer Quiz', group: 'Orbital Mechanics', assigned: 'Oct 25', due: 'Nov 1', done: 14, total: 14, status: 'Complete', scheme: 'good' },
  { title: 'Lab 3: Ion Thruster Fuel Flow', group: 'Propulsion Systems', assigned: 'Oct 22', due: 'Oct 29', done: 9, total: 11, status: 'On Track', scheme: 'good' },
  { title: 'Mission Design Pitch Deck', group: 'Mission Design', assigned: 'Oct 20', due: 'Nov 5', done: 5, total: 9, status: 'Due Soon', scheme: 'warn' },
  { title: 'Two-Body Problem Set', group: 'Astrodynamics', assigned: 'Oct 30', due: 'Nov 6', done: 3, total: 12, status: 'Due Soon', scheme: 'warn' },
  { title: 'Link Budget Calculation', group: 'Satellite Comms', assigned: 'Oct 27', due: 'Nov 3', done: 6, total: 18, status: 'Overdue', scheme: 'bad' },
  { title: 'Perturbation Analysis Report', group: 'Orbital Mechanics', assigned: 'Nov 1', due: 'Nov 12', done: 0, total: 14, status: 'Not Started', scheme: 'neutral' },
];

export const statusTag = {
  paid: ['good', 'Paid'],
  pending: ['warn', 'Pending'],
  overdue: ['bad', 'Overdue'],
};

export const matLabel = { pdf: 'PDF', video: 'Video', slides: 'Slides' };

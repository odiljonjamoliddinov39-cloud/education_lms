import { groups, students, lessons, homework } from './entities.js';

const GROUP_SEED = [
  { name: 'Orbital Mechanics', level: 'Level 2', instructor: 'Dr. Aris Thorne', sessions: [{ day: 'Mon', time: '16:00–17:30', room: 'Room B2' }, { day: 'Thu', time: '16:00–17:30', room: 'Room B2' }] },
  { name: 'Propulsion Systems', level: 'Level 3', instructor: 'Prof. Sarah Vance', sessions: [{ day: 'Tue', time: '17:00–18:30', room: 'Room A1' }, { day: 'Fri', time: '17:00–18:30', room: 'Room A1' }] },
  { name: 'Satellite Comms', level: 'Level 1', instructor: 'Elena Vostrikova', sessions: [{ day: 'Mon', time: '14:00–15:30', room: 'Room C3' }, { day: 'Wed', time: '14:00–15:30', room: 'Room C3' }] },
  { name: 'Mission Design', level: 'Level 3', instructor: 'Dr. Marcus Webb', sessions: [{ day: 'Wed', time: '16:30–18:00', room: 'Room A2' }, { day: 'Sat', time: '10:00–11:30', room: 'Room A2' }] },
  { name: 'Astrodynamics', level: 'Level 2', instructor: 'Dr. Aris Thorne', sessions: [{ day: 'Tue', time: '15:00–16:30', room: 'Room B1' }, { day: 'Thu', time: '15:00–16:30', room: 'Room B1' }] },
  { name: 'Rocket Structures', level: 'Level 1', instructor: 'Prof. Sarah Vance', sessions: [{ day: 'Mon', time: '10:00–11:30', room: 'Room C1' }, { day: 'Thu', time: '10:00–11:30', room: 'Room C1' }] },
];

const STUDENT_SEED = [
  { name: 'Elena Rostova', group: 'Satellite Comms', paymentStatus: 'paid', amountDue: 0, dueDate: 'Paid Nov 1', parentName: 'Marta Rostova', parentRelation: 'Mother', parentPhone: '+1 555-0114', parentEmail: 'marta.r@mail.com', lastContact: 'Oct 30' },
  { name: 'Kwame Boateng', group: 'Orbital Mechanics', paymentStatus: 'pending', amountDue: 180, dueDate: 'Nov 5', parentName: 'Ama Boateng', parentRelation: 'Mother', parentPhone: '+1 555-0128', parentEmail: 'ama.b@mail.com', lastContact: 'Oct 22' },
  { name: 'Yuki Tanaka', group: 'Propulsion Systems', paymentStatus: 'overdue', amountDue: 240, dueDate: 'was Oct 20', parentName: 'Haruto Tanaka', parentRelation: 'Father', parentPhone: '+1 555-0142', parentEmail: 'haruto.t@mail.com', lastContact: 'Sep 30' },
  { name: 'Sofia Marín', group: 'Mission Design', paymentStatus: 'paid', amountDue: 0, dueDate: 'Paid Oct 28', parentName: 'Diego Marín', parentRelation: 'Father', parentPhone: '+1 555-0157', parentEmail: 'diego.m@mail.com', lastContact: 'Oct 28' },
  { name: 'Noah Whitfield', group: 'Astrodynamics', paymentStatus: 'pending', amountDue: 180, dueDate: 'Nov 8', parentName: 'Claire Whitfield', parentRelation: 'Mother', parentPhone: '+1 555-0163', parentEmail: 'claire.w@mail.com', lastContact: 'Oct 12' },
  { name: 'Priya Nair', group: 'Orbital Mechanics', paymentStatus: 'overdue', amountDue: 180, dueDate: 'was Oct 15', parentName: 'Rajesh Nair', parentRelation: 'Father', parentPhone: '+1 555-0179', parentEmail: 'rajesh.n@mail.com', lastContact: 'Sep 28' },
  { name: 'Lucas Ferreira', group: 'Satellite Comms', paymentStatus: 'paid', amountDue: 0, dueDate: 'Paid Nov 1', parentName: 'Ana Ferreira', parentRelation: 'Mother', parentPhone: '+1 555-0185', parentEmail: 'ana.f@mail.com', lastContact: 'Nov 1' },
  { name: 'Zainab Idris', group: 'Propulsion Systems', paymentStatus: 'pending', amountDue: 240, dueDate: 'Nov 10', parentName: 'Amina Idris', parentRelation: 'Mother', parentPhone: '+1 555-0191', parentEmail: 'amina.i@mail.com', lastContact: 'Oct 19' },
  { name: 'Ethan Brooks', group: 'Mission Design', paymentStatus: 'paid', amountDue: 0, dueDate: 'Paid Oct 30', parentName: 'Karen Brooks', parentRelation: 'Mother', parentPhone: '+1 555-0177', parentEmail: 'karen.b@mail.com', lastContact: 'Oct 30' },
  { name: 'Mateo Silva', group: 'Rocket Structures', paymentStatus: 'paid', amountDue: 0, dueDate: 'Paid Oct 26', parentName: 'Luisa Silva', parentRelation: 'Mother', parentPhone: '+1 555-0203', parentEmail: 'luisa.s@mail.com', lastContact: 'Oct 26' },
  { name: 'Ingrid Solberg', group: 'Astrodynamics', paymentStatus: 'pending', amountDue: 180, dueDate: 'Nov 9', parentName: 'Ole Solberg', parentRelation: 'Father', parentPhone: '+1 555-0219', parentEmail: 'ole.s@mail.com', lastContact: 'Oct 15' },
];

const LESSON_SEED = [
  { date: 'Nov 3', topic: 'Link Budget Basics', group: 'Satellite Comms', materials: ['pdf', 'video'], status: 'published' },
  { date: 'Nov 4', topic: 'Hohmann Transfer Orbits', group: 'Orbital Mechanics', materials: ['slides', 'pdf'], status: 'published' },
  { date: 'Nov 5', topic: 'Ion Thruster Fundamentals', group: 'Propulsion Systems', materials: ['pdf'], status: 'published' },
  { date: 'Nov 6', topic: 'Trade Study Methodology', group: 'Mission Design', materials: ['pdf'], status: 'published' },
  { date: 'Nov 7', topic: 'Two-Body Problem', group: 'Astrodynamics', materials: ['video'], status: 'published' },
  { date: 'Nov 10', topic: 'Antenna Patterns', group: 'Satellite Comms', materials: ['slides'], status: 'draft' },
  { date: 'Nov 11', topic: 'Orbital Perturbations', group: 'Orbital Mechanics', materials: ['video'], status: 'draft' },
  { date: 'Nov 12', topic: 'Specific Impulse Calculations', group: 'Propulsion Systems', materials: ['slides', 'pdf'], status: 'published' },
];

// [groupName, title, assignedDate, dueDate, submittedStudentNames]
const HOMEWORK_SEED = [
  ['Orbital Mechanics', 'Hohmann Transfer Quiz', 'Oct 25', 'Nov 1', ['Kwame Boateng', 'Priya Nair']],
  ['Orbital Mechanics', 'Perturbation Analysis Report', 'Nov 1', 'Nov 12', []],
  ['Propulsion Systems', 'Lab 3: Ion Thruster Fuel Flow', 'Oct 22', 'Oct 29', ['Zainab Idris']],
  ['Mission Design', 'Mission Design Pitch Deck', 'Oct 20', 'Nov 5', ['Sofia Marín']],
  ['Astrodynamics', 'Two-Body Problem Set', 'Oct 30', 'Nov 6', []],
  ['Satellite Comms', 'Link Budget Calculation', 'Oct 27', 'Nov 3', []],
  ['Rocket Structures', 'Structural Load Analysis', 'Nov 1', 'Nov 10', []],
];

export function seedIfEmpty() {
  if (groups.list().length > 0) return;

  const groupIdByName = {};
  for (const g of GROUP_SEED) {
    const row = groups.create({ name: g.name, level: g.level, instructor: g.instructor, sessions: g.sessions });
    groupIdByName[g.name] = row.id;
  }

  const studentIdByName = {};
  for (const s of STUDENT_SEED) {
    const { group, ...fields } = s;
    const row = students.create({ ...fields, groupId: groupIdByName[group] ?? null });
    studentIdByName[s.name] = row.id;
  }

  for (const l of LESSON_SEED) {
    const { group, ...fields } = l;
    lessons.create({ ...fields, groupId: groupIdByName[group] ?? null });
  }

  for (const [groupName, title, assignedDate, dueDate, submittedNames] of HOMEWORK_SEED) {
    const submissions = {};
    for (const name of submittedNames) {
      const id = studentIdByName[name];
      if (id) submissions[id] = { submitted: true, submittedAt: new Date().toISOString() };
    }
    homework.create({ title, groupId: groupIdByName[groupName] ?? null, assignedDate, dueDate, submissions });
  }

  console.log(`Seeded ${GROUP_SEED.length} groups, ${STUDENT_SEED.length} students, ${LESSON_SEED.length} lessons, ${HOMEWORK_SEED.length} homework assignments.`);
}

import { useMemo, useState } from 'react';
import { students, statusTag } from '../data.js';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'pending', label: 'Pending' },
  { key: 'overdue', label: 'Overdue' },
];

export default function Students() {
  const [filter, setFilter] = useState('all');
  const counts = useMemo(() => {
    const c = { all: students.length, paid: 0, pending: 0, overdue: 0 };
    students.forEach((s) => c[s.status]++);
    return c;
  }, []);
  const rows = filter === 'all' ? students : students.filter((s) => s.status === filter);

  return (
    <div className="content">
      <div className="filters">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className="filter"
            data-active={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label} · {counts[f.key]}
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Student</th>
              <th>Group / Level</th>
              <th>Payment</th>
              <th>Amount Due</th>
              <th>Due Date</th>
              <th>Parent</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const [scheme, label] = statusTag[s.status];
              return (
                <tr key={s.name}>
                  <td>
                    <div className="who">
                      <Avatar tint={s.tint} initials={s.init} />
                      <div className="who__name">{s.name}</div>
                    </div>
                  </td>
                  <td>
                    {s.group} <Tag scheme="neutral">{s.level}</Tag>
                  </td>
                  <td>
                    <Tag scheme={scheme} dot>
                      {label}
                    </Tag>
                  </td>
                  <td className="amt">{s.amt ? `$${s.amt}` : '—'}</td>
                  <td className="date">{s.due}</td>
                  <td>{s.parent}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

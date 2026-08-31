import { homework } from '../data.js';
import Tag from '../components/Tag.jsx';

function fillColor(pct) {
  if (pct >= 80) return 'var(--good)';
  if (pct >= 40) return 'var(--warn)';
  return 'var(--bad)';
}

export default function Homework() {
  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">Assignments</span>
        <span className="section__note">Submission monitoring</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Assignment</th>
              <th>Group</th>
              <th>Assigned</th>
              <th>Due</th>
              <th>Submitted</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {homework.map((h) => {
              const pct = Math.round((h.done / h.total) * 100);
              return (
                <tr key={h.title}>
                  <td className="who__name">{h.title}</td>
                  <td>
                    <Tag scheme="neutral">{h.group}</Tag>
                  </td>
                  <td className="date">{h.assigned}</td>
                  <td className="date">{h.due}</td>
                  <td style={{ minWidth: 140 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="progress" style={{ flex: 1 }}>
                        <span style={{ width: `${pct}%`, background: fillColor(pct) }} />
                      </div>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)', flexShrink: 0 }}>
                        {h.done}/{h.total}
                      </span>
                    </div>
                  </td>
                  <td>
                    <Tag scheme={h.scheme}>{h.status}</Tag>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

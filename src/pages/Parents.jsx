import { parents } from '../data.js';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import { IconMessage, IconPhone } from '../components/icons.jsx';

export default function Parents() {
  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">Parent Directory</span>
        <span className="section__note">Linked via student roster</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Student</th>
              <th>Parent / Guardian</th>
              <th>Phone</th>
              <th>Email</th>
              <th>Last Contact</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {parents.map((p) => (
              <tr key={p.student}>
                <td>
                  <div className="who">
                    <Avatar tint={p.tint} initials={p.init} />
                    <div className="who__name">{p.student}</div>
                  </div>
                </td>
                <td>
                  {p.parent} <Tag scheme="neutral">{p.rel}</Tag>
                </td>
                <td className="mono">{p.phone}</td>
                <td>{p.email}</td>
                <td className="date">{p.last}</td>
                <td>
                  <div className="row-actions">
                    <button className="iconbtn" title="Message">
                      <IconMessage />
                    </button>
                    <button className="iconbtn" title="Call">
                      <IconPhone />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

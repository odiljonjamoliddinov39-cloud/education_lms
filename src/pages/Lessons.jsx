import { lessons, matLabel } from '../data.js';
import Tag from '../components/Tag.jsx';
import { IconFile, IconVideo, IconSlides } from '../components/icons.jsx';

const MAT_ICON = { pdf: IconFile, video: IconVideo, slides: IconSlides };

export default function Lessons() {
  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">Lesson Topics</span>
        <span className="section__note">Upcoming two weeks</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Topic</th>
              <th>Group</th>
              <th>Materials</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {lessons.map((l) => (
              <tr key={l.topic}>
                <td className="date">{l.date}</td>
                <td className="who__name">{l.topic}</td>
                <td>
                  <Tag scheme="neutral">{l.group}</Tag>
                </td>
                <td>
                  <div className="chip-row">
                    {l.mats.map((m) => {
                      const MatIcon = MAT_ICON[m];
                      return (
                        <Tag scheme="accent" key={m}>
                          <span className="material-icon">
                            <MatIcon />
                          </span>
                          {matLabel[m]}
                        </Tag>
                      );
                    })}
                  </div>
                </td>
                <td>
                  <Tag scheme={l.status === 'published' ? 'good' : 'neutral'}>
                    {l.status === 'published' ? 'Published' : 'Draft'}
                  </Tag>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

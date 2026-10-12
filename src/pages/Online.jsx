import { useEffect, useRef, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import { IconGlobe, IconSheet } from '../components/icons.jsx';

const TABS = ['groups', 'payments', 'operators', 'summary'];

const STATE_SCHEME = {
  staff: 'accent', active: 'good', frozen: 'neutral', not_started: 'neutral',
  expired: 'bad', revoked: 'bad', pending: 'neutral', none: 'neutral',
};

function pickAny(obj, keys) {
  for (const key of keys) {
    if (obj && obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}

// Loads one online/* endpoint on demand (when `enabled` first turns true,
// and again whenever `path` itself changes — e.g. a date range or a
// selected group). A 503 means the integration isn't connected yet, which
// every tab renders the same friendly way rather than as an error.
function useOnlineResource(path, enabled) {
  const [state, setState] = useState({ data: null, loading: false, error: '', notConnected: false });
  const loadedOnce = useRef(false);

  // Only the first load for a given path shows the loading state —
  // StatusBlock below swaps a tab's whole content out for a loading
  // message while loading is true, so re-showing it on every "Sync now"
  // reload would collapse that tab's content and scroll the page back up.
  async function load() {
    setState((s) => ({ ...s, loading: !loadedOnce.current, error: '', notConnected: false }));
    try {
      const data = await api(path);
      setState({ data, loading: false, error: '', notConnected: false });
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setState({ data: null, loading: false, error: '', notConnected: true });
      } else {
        setState({ data: null, loading: false, error: err instanceof ApiError ? err.message : 'Something went wrong', notConnected: false });
      }
    } finally {
      loadedOnce.current = true;
    }
  }

  useEffect(() => {
    loadedOnce.current = false;
    if (enabled && path) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, path]);

  return { ...state, reload: load };
}

function StatusBlock({ res, notConnectedText, loadingText }) {
  if (res.notConnected) return <div className="section__note" style={{ padding: '18px 0' }}>{notConnectedText}</div>;
  if (res.loading) return <p className="section__note">{loadingText}</p>;
  if (res.error) return <div className="login__error">{res.error}</div>;
  return null;
}

export default function Online() {
  const { t, tr } = useLanguage();
  const on = tr.online;
  const [tab, setTab] = useState('groups');
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [kpiRange, setKpiRange] = useState({ from: '', to: '' });
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const [exporting, setExporting] = useState(false);

  async function onExport() {
    setExporting(true);
    try {
      await downloadFile('/online/export', 'online.xlsx');
    } catch (err) {
      alert(err instanceof ApiError ? err.message : t('common.exportError'));
    } finally {
      setExporting(false);
    }
  }

  const groupsRes = useOnlineResource('/online/groups', tab === 'groups');
  const rosterRes = useOnlineResource(selectedGroup ? `/online/groups/${selectedGroup.id}/roster` : null, Boolean(selectedGroup));
  const paymentsRes = useOnlineResource('/online/payments/summary', tab === 'payments');
  const kpiQuery = kpiRange.from && kpiRange.to ? `?from=${kpiRange.from}&to=${kpiRange.to}` : '';
  const operatorsRes = useOnlineResource(`/online/operators-kpi${kpiQuery}`, tab === 'operators');
  const summaryRes = useOnlineResource('/online/summary', tab === 'summary');

  async function onSync() {
    setSyncing(true);
    setSyncNote('');
    try {
      await api('/online/sync', { method: 'POST', body: { force: false } });
      setSyncNote(on.syncDone);
      groupsRes.reload();
      rosterRes.reload();
      paymentsRes.reload();
      summaryRes.reload();
    } catch (err) {
      setSyncNote(err instanceof ApiError ? err.message : on.syncFailed);
    } finally {
      setSyncing(false);
    }
  }

  const operatorRows = (() => {
    const data = operatorsRes.data;
    if (Array.isArray(data)) return data;
    return pickAny(data, ['results', 'items', 'operators']) || [];
  })();

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{on.title}</span>
        <span className="section__note">{on.subtitle}</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              className={`btn btn--sm ${tab === key ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setTab(key)}
            >
              {on.tabs[key]}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {syncNote && <span className="section__note">{syncNote}</span>}
          <button type="button" className="btn btn--ghost btn--sm" disabled={exporting} onClick={onExport}>
            <IconSheet /> {exporting ? t('common.exporting') : t('common.exportXlsx')}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" disabled={syncing} onClick={onSync}>
            {syncing ? on.syncing : on.syncNow}
          </button>
        </div>
      </div>

      {tab === 'groups' && (
        <>
          <StatusBlock res={groupsRes} notConnectedText={on.notConnected} loadingText={on.loading} />
          {!groupsRes.notConnected && !groupsRes.loading && !groupsRes.error && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{on.colTitle}</th><th>{on.colLevel}</th><th>{on.colCapacity}</th>
                    <th>{on.colPrice}</th><th>{on.colMembers}</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {(groupsRes.data?.items || []).length === 0 ? (
                    <tr><td colSpan={6} className="section__note">{on.noGroups}</td></tr>
                  ) : (
                    groupsRes.data.items.map((g) => (
                      <tr key={g.id}>
                        <td>
                          <div className="who__name">{g.title || '—'}</div>
                        </td>
                        <td>{g.level ? <Tag scheme="neutral">{g.level}</Tag> : '—'}</td>
                        <td className="mono">{g.capacity ?? '—'}</td>
                        <td className="mono">
                          {g.salePrice != null ? g.salePrice.toLocaleString() : '—'}
                          {g.priceAmount != null && g.priceAmount !== g.salePrice && (
                            <span className="section__note" style={{ marginLeft: 6, textDecoration: 'line-through' }}>
                              {g.priceAmount.toLocaleString()}
                            </span>
                          )}
                        </td>
                        <td className="mono">{g.activeMemberCount}/{g.memberCount}</td>
                        <td>
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelectedGroup(g)}>
                            {on.viewRoster}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {selectedGroup && (
            <div className="panel-form" style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="who__name">{on.rosterTitle} — {selectedGroup.title}</div>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelectedGroup(null)}>{t('common.close')}</button>
              </div>
              <StatusBlock res={rosterRes} notConnectedText={on.notConnected} loadingText={on.loading} />
              {!rosterRes.notConnected && !rosterRes.loading && !rosterRes.error && (
                <div className="table-wrap" style={{ marginTop: 10 }}>
                  <table>
                    <thead>
                      <tr><th>{on.colName}</th><th>{on.colPhone}</th><th>{on.colState}</th><th>{on.colDaysLeft}</th></tr>
                    </thead>
                    <tbody>
                      {(rosterRes.data?.items || []).length === 0 ? (
                        <tr><td colSpan={4} className="section__note">{on.noRoster}</td></tr>
                      ) : (
                        rosterRes.data.items.map((m, i) => (
                          <tr key={m.studentId ?? i}>
                            <td>{m.name || '—'}</td>
                            <td className="mono">{m.phone || '—'}</td>
                            <td><Tag scheme={STATE_SCHEME[m.state] || 'neutral'}>{m.state || '—'}</Tag></td>
                            <td className="mono">{m.daysLeft ?? m.frozenDaysRemaining ?? m.pendingDays ?? '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'payments' && (
        <>
          <StatusBlock res={paymentsRes} notConnectedText={on.notConnected} loadingText={on.loading} />
          {!paymentsRes.notConnected && !paymentsRes.loading && !paymentsRes.error && paymentsRes.data && (
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-card__icon" data-tone="accent"><IconGlobe /></div>
                <div>
                  <div className="stat-card__value mono">{paymentsRes.data.totalPaid.toLocaleString()}</div>
                  <div className="stat-card__label">{on.totalPaid}</div>
                  <div className="stat-card__meta">{on.ofAmount(paymentsRes.data.totalAmount.toLocaleString())}</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-card__icon" data-tone="bad"><IconGlobe /></div>
                <div>
                  <div className="stat-card__value mono">{paymentsRes.data.totalDebt.toLocaleString()}</div>
                  <div className="stat-card__label">{on.totalDebt}</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-card__icon" data-tone="good"><IconGlobe /></div>
                <div>
                  <div className="stat-card__value mono">{paymentsRes.data.fullyPaidCount}</div>
                  <div className="stat-card__label">{on.fullyPaidCount}</div>
                  <div className="stat-card__meta">{on.ofCount(paymentsRes.data.count)}</div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'operators' && (
        <>
          <div className="panel-form__grid" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 14, maxWidth: 420 }}>
            <label className="field">
              <span>{on.fromDate}</span>
              <input type="date" value={kpiRange.from} onChange={(e) => setKpiRange({ ...kpiRange, from: e.target.value })} />
            </label>
            <label className="field">
              <span>{on.toDate}</span>
              <input type="date" value={kpiRange.to} onChange={(e) => setKpiRange({ ...kpiRange, to: e.target.value })} />
            </label>
          </div>
          <StatusBlock res={operatorsRes} notConnectedText={on.notConnected} loadingText={on.loading} />
          {!operatorsRes.notConnected && !operatorsRes.loading && !operatorsRes.error && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>{on.colOperator}</th><th>{on.colStudentsBrought}</th><th>{on.colRevenue}</th><th>{on.colCommission}</th></tr>
                </thead>
                <tbody>
                  {operatorRows.length === 0 ? (
                    <tr><td colSpan={4} className="section__note">{on.noOperatorData}</td></tr>
                  ) : (
                    operatorRows.map((row, i) => (
                      <tr key={i}>
                        <td>{pickAny(row, ['name', 'title', 'operator', 'full_name']) ?? '—'}</td>
                        <td className="mono">{pickAny(row, ['students_count', 'student_count', 'count']) ?? '—'}</td>
                        <td className="mono">{(pickAny(row, ['amount', 'total_amount', 'revenue']) ?? 0).toLocaleString?.() ?? '—'}</td>
                        <td className="mono">{(pickAny(row, ['commission', 'commission_amount']) ?? 0).toLocaleString?.() ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
          {operatorRows.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary className="section__note">{on.viewRaw}</summary>
              <pre className="mono" style={{ fontSize: 12, overflowX: 'auto', padding: 12 }}>{JSON.stringify(operatorsRes.data, null, 2)}</pre>
            </details>
          )}
        </>
      )}

      {tab === 'summary' && (
        <>
          <StatusBlock res={summaryRes} notConnectedText={on.notConnected} loadingText={on.loading} />
          {!summaryRes.notConnected && !summaryRes.loading && !summaryRes.error && summaryRes.data && (
            <>
              <div className="stat-grid">
                <div className="stat-card">
                  <div className="stat-card__icon" data-tone="accent"><IconGlobe /></div>
                  <div>
                    <div className="stat-card__value mono">{pickAny(summaryRes.data, ['pending_receipts', 'pending_receipts_count']) ?? '—'}</div>
                    <div className="stat-card__label">{on.pendingReceipts}</div>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-card__icon" data-tone="bad"><IconGlobe /></div>
                  <div>
                    <div className="stat-card__value mono">{pickAny(summaryRes.data, ['expired_memberships', 'expired_memberships_count']) ?? '—'}</div>
                    <div className="stat-card__label">{on.expiredMemberships}</div>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-card__icon" data-tone="accent"><IconGlobe /></div>
                  <div>
                    <div className="stat-card__value mono">{pickAny(summaryRes.data, ['existing_requests', 'existing_requests_count']) ?? '—'}</div>
                    <div className="stat-card__label">{on.existingRequests}</div>
                  </div>
                </div>
              </div>
              <details style={{ marginTop: 10 }}>
                <summary className="section__note">{on.viewRaw}</summary>
                <pre className="mono" style={{ fontSize: 12, overflowX: 'auto', padding: 12 }}>{JSON.stringify(summaryRes.data, null, 2)}</pre>
              </details>
            </>
          )}
        </>
      )}
    </div>
  );
}

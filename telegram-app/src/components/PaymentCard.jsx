export default function PaymentCard({ child, t }) {
  const statusKey = child.paymentStatus === 'paid' ? 'paid' : child.paymentStatus === 'overdue' ? 'overdue' : 'pending';
  const cls = statusKey === 'paid' ? 'good' : statusKey === 'overdue' ? 'bad' : 'warn';

  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="section-title" style={{ margin: 0 }}>{t('parent.payment.title')}</span>
        <span className={`pill ${cls}`}>{t(`parent.payment.${statusKey}`)}</span>
      </div>
      <div className="payment-grid">
        <div>
          <div className="k">{t('parent.payment.amountDue')}</div>
          <div className="v">{(child.amountDue ?? 0).toLocaleString()}</div>
        </div>
        <div>
          <div className="k">{t('parent.payment.dueDate')}</div>
          <div className="v">{child.dueDate || '—'}</div>
        </div>
      </div>
    </div>
  );
}

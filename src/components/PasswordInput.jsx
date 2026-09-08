import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconEye, IconEyeOff } from './icons.jsx';

export default function PasswordInput({ value, onChange, ...inputProps }) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <input type={visible ? 'text' : 'password'} value={value} onChange={onChange} {...inputProps} />
      <button
        type="button"
        className="password-field__toggle"
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        title={visible ? t('common.hidePassword') : t('common.showPassword')}
        aria-label={visible ? t('common.hidePassword') : t('common.showPassword')}
      >
        {visible ? <IconEyeOff /> : <IconEye />}
      </button>
    </div>
  );
}

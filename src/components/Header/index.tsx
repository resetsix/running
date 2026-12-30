import { Link } from 'react-router-dom';
import useSiteMetadata from '@/hooks/useSiteMetadata';
import { useLanguage } from '@/hooks/useLanguage';
import useLabels from '@/hooks/useLabels';
import { useTheme, Theme } from '@/hooks/useTheme';
import styles from './style.module.css';

export const NavActions = () => {
  const { navLinks } = useSiteMetadata();
  const { language, setLanguage } = useLanguage();
  const labels = useLabels();
  const { theme, setTheme } = useTheme();

  const handleToggle = () => {
    const nextTheme: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
  };

  const currentIcon =
    theme === 'dark' ? (
      <svg
        width="22"
        height="23"
        viewBox="0 0 22 23"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M21.7519 15.0137C20.597 15.4956 19.3296 15.7617 18 15.7617C12.6152 15.7617 8.25 11.3965 8.25 6.01171C8.25 4.68211 8.51614 3.41468 8.99806 2.25977C5.47566 3.72957 3 7.20653 3 11.2617C3 16.6465 7.36522 21.0117 12.75 21.0117C16.8052 21.0117 20.2821 18.536 21.7519 15.0137Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ) : (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M12 3.00464V5.25464M18.364 5.64068L16.773 7.23167M21 12.0046H18.75M18.364 18.3686L16.773 16.7776M12 18.7546V21.0046M7.22703 16.7776L5.63604 18.3686M5.25 12.0046H3M7.22703 7.23167L5.63604 5.64068M15.75 12.0046C15.75 14.0757 14.0711 15.7546 12 15.7546C9.92893 15.7546 8.25 14.0757 8.25 12.0046C8.25 9.93357 9.92893 8.25464 12 8.25464C14.0711 8.25464 15.75 9.93357 15.75 12.0046Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );

  const nextThemeLabel =
    theme === 'dark'
      ? labels.switchToLightThemeLabel
      : labels.switchToDarkThemeLabel;

  return (
    <div className={styles.headerActions}>
      {navLinks.map((n, i) => (
        <a key={i} href={n.url} className={styles.navLink}>
          {n.name}
        </a>
      ))}
      <div className={styles.languageToggle}>
        <button
          type="button"
          onClick={() => setLanguage('zh-CN')}
          className={`${styles.languageButton} ${language === 'zh-CN' ? styles.languageButtonActive : ''}`}
          aria-label={labels.switchToChineseLabel}
          title={labels.switchToChineseLabel}
        >
          {labels.languageZhLabel}
        </button>
        <button
          type="button"
          onClick={() => setLanguage('en')}
          className={`${styles.languageButton} ${language === 'en' ? styles.languageButtonActive : ''}`}
          aria-label={labels.switchToEnglishLabel}
          title={labels.switchToEnglishLabel}
        >
          {labels.languageEnLabel}
        </button>
      </div>
      <div className="flex items-center">
        <button
          type="button"
          onClick={handleToggle}
          className={`${styles.themeButton} ${styles.themeButtonActive}`}
          aria-label={nextThemeLabel}
          title={nextThemeLabel}
        >
          <div className={styles.iconWrapper}>{currentIcon}</div>
        </button>
      </div>
    </div>
  );
};

interface HeaderProps {
  sticky?: boolean;
}

const Header = ({ sticky = true }: HeaderProps) => {
  const { logo, siteUrl } = useSiteMetadata();

  return (
    <header
      id="site-header"
      data-sticky={sticky}
      className={`${styles.header} ${sticky ? 'sticky top-0' : 'relative'} z-30 w-full`}
    >
      <nav className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-6 lg:px-16 lg:pt-12">
        <Link to={siteUrl}>
          <picture>
            <img className="h-16 w-16 rounded-full" alt="logo" src={logo} />
          </picture>
        </Link>
        <NavActions />
      </nav>
    </header>
  );
};

export default Header;

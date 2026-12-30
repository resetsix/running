import PropTypes from 'prop-types';
import React from 'react';
import { Helmet } from 'react-helmet-async';
import Header from '@/components/Header';
import useSiteMetadata from '@/hooks/useSiteMetadata';
import useLabels from '@/hooks/useLabels';

interface LayoutProps extends React.PropsWithChildren {
  flushBottom?: boolean;
  hideHeader?: boolean;
  stickyHeader?: boolean;
}

const Layout = ({
  children,
  flushBottom = false,
  hideHeader = false,
  stickyHeader = true,
}: LayoutProps) => {
  const { siteTitle, description } = useSiteMetadata();
  const labels = useLabels();

  const contentClassName = hideHeader
    ? flushBottom
      ? 'mx-auto max-w-screen-2xl px-4 pb-0 lg:flex lg:items-start lg:px-16 lg:pb-0'
      : 'mx-auto mb-16 max-w-screen-2xl px-4 lg:flex lg:items-start lg:px-16'
    : flushBottom
      ? 'mx-auto max-w-screen-2xl p-4 pb-0 lg:flex lg:p-16 lg:pb-0'
      : 'mx-auto mb-16 max-w-screen-2xl p-4 lg:flex lg:p-16';

  return (
    <>
      <Helmet>
        <html lang={labels.htmlLang} />
        <title>{siteTitle}</title>
        <meta name="description" content={description} />
        <meta name="keywords" content={labels.metaKeywords} />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
      </Helmet>
      {!hideHeader && <Header sticky={stickyHeader} />}
      <div className={contentClassName}>{children}</div>
    </>
  );
};

Layout.propTypes = {
  children: PropTypes.node.isRequired,
  flushBottom: PropTypes.bool,
  hideHeader: PropTypes.bool,
  stickyHeader: PropTypes.bool,
};

export default Layout;

import React, { Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Spinner } from '@fluentui/react-components';
import { AppNav } from './AppNav';
import { Content } from './Content';
import { useLayoutStyles, useSuspenseFallbackStyles } from './Layout.styles';
import { navigationConfig } from '../../config/navigation';

export interface LayoutProps {
  children?: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const styles = useLayoutStyles();
  const fallbackStyles = useSuspenseFallbackStyles();
  const location = useLocation();
  const navigate = useNavigate();

  // A CMR app never runs inside a model-driven app, so navigation stays in-app.
  const handleNavigate = (path: string) => {
    navigate(path);
  };

  return (
    <div className={styles.root}>
      <div className={styles.nav}>
        <AppNav
          config={navigationConfig}
          currentPath={location.pathname}
          onNavigate={handleNavigate}
          isMda={false}
        />
      </div>
      <Content>
        <Suspense fallback={<div className={fallbackStyles.container}><Spinner size="large" /></div>}>
          {children}
        </Suspense>
      </Content>
    </div>
  );
};

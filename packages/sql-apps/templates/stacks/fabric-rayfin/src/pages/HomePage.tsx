import { useEffect, useState } from 'react';

import { registry } from '@/generated/api';
import { useAuth } from '@/hooks/AuthContext';
import { AppShell, type AppStatus } from '@/kit';
import { screens } from '@/screens';
import { onDataWaking } from '@/services/wake';
import { theme } from '@/theme';

const appName = '{{appName}}';
const description = {{descriptionJson}};

/**
 * The signed-in app. The layout, the accent color, and the navigation come from theme.ts and the
 * kit; each table gets its pages from src/generated. Add your own screens in src/screens: they
 * come first in the navigation.
 */
export function HomePage() {
  const { signOut, user } = useAuth();
  const [status, setStatus] = useState<AppStatus>({ label: 'Online', tone: 'ok' });

  useEffect(
    () =>
      // The SQL database in Fabric pauses when idle; the first call after a pause can take a minute.
      onDataWaking((waking) =>
        setStatus(
          waking
            ? { label: 'Waking up the database…', tone: 'busy' }
            : { label: 'Online', tone: 'ok' }
        )
      ),
    []
  );

  return (
    <AppShell
      name={appName}
      description={description}
      theme={theme}
      registry={registry}
      screens={screens}
      status={status}
      user={user?.email ?? user?.name}
      onSignOut={() => void signOut()}
    />
  );
}

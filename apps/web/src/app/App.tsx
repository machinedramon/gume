import { useMemo } from 'react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AccountDetail } from '../features/account/AccountDetail';
import { OwnerPage } from '../features/owner/OwnerPage';
import { WorkbenchLayout } from '../features/queue/WorkbenchLayout';
import { createHttpAssistant } from '../infra/assistant';
import { createLocalStorageRepository } from '../infra/repository';
import { ToastProvider } from '../ui/molecules';
import { AssistantProvider } from './assistant';
import { NotFound, Shell } from './Shell';
import { WorkbenchProvider } from './store';
import { ThemeProvider } from './theme';

const router = createBrowserRouter([
  {
    path: '/',
    element: <Shell />,
    children: [
      {
        element: <WorkbenchLayout />,
        children: [
          { index: true, element: <AccountDetail /> },
          { path: 'accounts/:accountId', element: <AccountDetail /> },
        ],
      },
      { path: 'owner', element: <OwnerPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

/** Composition root: the only place that knows which adapters are in use. */
export function App() {
  const repository = useMemo(() => createLocalStorageRepository(), []);
  const assistant = useMemo(() => createHttpAssistant(), []);
  return (
    <ThemeProvider>
      <WorkbenchProvider repository={repository}>
        <AssistantProvider assistant={assistant}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </AssistantProvider>
      </WorkbenchProvider>
    </ThemeProvider>
  );
}

import { useHashRoute } from './router/useHashRoute';
import { matchPath } from './router/hashRouter';
import { DashboardPage } from './pages/DashboardPage';
import { BannersPage } from './pages/BannersPage';
import { BannerDetailPage } from './pages/BannerDetailPage';
import { BannerPreviewPage } from './pages/BannerPreviewPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { ImagesPage } from './pages/ImagesPage';
import { NewBannerPage } from './pages/NewBannerPage';
import { BuilderPage } from './pages/BuilderPage';
import { PeoplePage } from './pages/PeoplePage';
import { AccessGate } from './access/AccessGate';

/**
 * App routes (hash based so the static build works on any host):
 *
 *   #/                 dashboard
 *   #/banners          created banners list
 *   #/banners/:id      dedicated page for one created banner (live preview)
 *   #/banners/:id/preview  every size of a banner playing side by side
 *   #/templates        saved + built-in banner templates
 *   #/images           image library
 *   #/new              pick a workflow + name for a new banner (creates the project)
 *   #/builder          redirects to #/new (every banner is a named project)
 *   #/builder/:id      editor for a banner project (auto-saves)
 *
 * Every route sits behind the access gate: nothing mounts or loads until the
 * signed-in person's access is ready (or the app runs in local mode).
 */
function App() {
  const { path } = useHashRoute();

  return (
    <AccessGate path={path}>
      <Routes path={path} />
    </AccessGate>
  );
}

function Routes({ path }: { path: string }) {
  const previewMatch = matchPath(path, '/banners/:id/preview');
  if (previewMatch) {
    return <BannerPreviewPage key={previewMatch.id} id={previewMatch.id} />;
  }

  const bannerMatch = matchPath(path, '/banners/:id');
  if (bannerMatch) {
    return <BannerDetailPage key={bannerMatch.id} id={bannerMatch.id} />;
  }

  const builderMatch = matchPath(path, '/builder/:id');
  if (builderMatch) {
    return <BuilderPage key={builderMatch.id} projectId={builderMatch.id} />;
  }

  switch (path) {
    case '/banners':
      return <BannersPage />;
    case '/templates':
      return <TemplatesPage />;
    case '/images':
      return <ImagesPage />;
    case '/people':
      return <PeoplePage />;
    case '/new':
      return <NewBannerPage />;
    case '/builder':
      return <BuilderPage />;
    default:
      return <DashboardPage />;
  }
}

export default App;

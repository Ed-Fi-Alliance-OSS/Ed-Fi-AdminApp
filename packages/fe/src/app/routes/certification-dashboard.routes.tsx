import { RouteObject } from 'react-router';
import { CertificationDashboardPage } from '../Pages/CertificationDashboard/CertificationDashboardPage';
import { CertificationReviewPage } from '../Pages/CertificationReview/CertificationReviewPage';
import { CertificationReviewStepsPage } from '../Pages/CertificationReview/CertificationReviewStepsPage';
import { routeDefinitions } from './paths';

export const getCertificationDashboardRoutes = (): RouteObject[] => [
  {
    path: routeDefinitions.certificationDashboard.index,
    element: <CertificationDashboardPage />,
    handle: { crumb: () => 'Certification dashboard' },
  },
  {
    path: routeDefinitions.certificationReview.index,
    element: <CertificationReviewPage />,
    handle: { crumb: () => 'Review' },
  },
  {
    path: routeDefinitions.certificationReviewSteps.index,
    element: <CertificationReviewStepsPage />,
    handle: { crumb: () => 'Steps' },
  },
];

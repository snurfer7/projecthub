/** ログイン後遷移先（User.landingPage）とプロジェクト一覧表示モードの対応 */

export const PROJECT_LANDING_PAGES = ['projects', 'gantt', 'kanban', 'time'] as const;
export type ProjectLandingPage = (typeof PROJECT_LANDING_PAGES)[number];

export const PROJECT_VIEW_OPTIONS: Array<{ value: ProjectLandingPage; label: string; view: 'list' | 'gantt' | 'kanban' | 'time' }> = [
  { value: 'projects', label: '一覧', view: 'list' },
  { value: 'gantt', label: 'ガントチャート', view: 'gantt' },
  { value: 'kanban', label: 'カンバン', view: 'kanban' },
  { value: 'time', label: '時間', view: 'time' },
];

export function isProjectsLanding(landingPage: string | undefined): boolean {
  return PROJECT_LANDING_PAGES.includes(landingPage as ProjectLandingPage);
}

export function resolveLandingForMenus(
  landingPage: string,
  showProjectsMenu: boolean,
  showCompanyMenu: boolean
): string {
  if (isProjectsLanding(landingPage) && !showProjectsMenu) return 'home';
  if (landingPage === 'companies' && !showCompanyMenu) return 'home';
  return landingPage;
}

export function landingPageToRoute(landingPage: string | undefined): string | undefined {
  if (!landingPage) return undefined;
  switch (landingPage) {
    case 'home':
      return '/home';
    case 'projects':
      return '/projects';
    case 'gantt':
      return '/projects?view=gantt';
    case 'kanban':
      return '/projects?view=kanban';
    case 'time':
      return '/projects?view=time';
    case 'companies':
      return '/companies';
    default:
      return undefined;
  }
}

export function parseProjectsViewParam(view: string | null): 'list' | 'gantt' | 'kanban' | 'time' | undefined {
  if (view === 'list' || view === 'gantt' || view === 'kanban' || view === 'time') return view;
  return undefined;
}

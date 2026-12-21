import type { Issue, Project } from '../types';
import {
  issueAssigneeUsers,
} from './issueAssignees';
import {
  compareIssuesBySorts,
  orderIssuesHierarchically,
  type IssueListSort,
} from './issueSort';
import {
  filterProjectsKeepingAncestorsOfTicketed,
  sortSiblingProjects,
  type ProjectListSort,
} from './projectTree';
import {
  issueSortsFromDisplay,
  isGroupableIssueSortKey,
  isTicketFirstDisplaySort,
  projectSortsFromDisplay,
  type DisplaySort,
} from './displaySort';

export type GanttTimeHeadingRow = {
  type: 'heading';
  rowKey: string;
  label: string;
  depth: number;
};

export type GanttTimeOrderedIssue = {
  issue: Issue;
  depth: number;
};

export type GanttTimeProjectRow = {
  type: 'project';
  rowKey: string;
  projectId: number;
  projectName: string;
  companyName: string | null;
  projectDueDate: string | null;
  projectStatus: string | null;
  totalEstimatedHours: number | null;
  totalActualHours: number | null;
  hoursFromDisplayedIssues: boolean;
  issues: GanttTimeOrderedIssue[];
  depth: number;
  hasChildren: boolean;
};

export type GanttTimeDisplayRow = GanttTimeHeadingRow | GanttTimeProjectRow;

type TreeUnit = {
  projectId: number;
  root: Issue;
  ordered: GanttTimeOrderedIssue[];
};

type GroupBucket = {
  id: string;
  label: string;
  empty: boolean;
  position: number;
};

function leadingGroupableIssueSorts(sorts: DisplaySort[]): DisplaySort[] {
  const leading: DisplaySort[] = [];
  for (const s of sorts) {
    if (s.scope !== 'issue' || !isGroupableIssueSortKey(s.key)) break;
    leading.push(s);
  }
  return leading;
}

function projectMeta(project: Project | undefined, projectId: number, fallbackName?: string) {
  return {
    projectId,
    projectName: project?.name ?? fallbackName ?? `Project ${projectId}`,
    companyName: project?.company?.name ?? null,
    projectDueDate: project?.dueDate || null,
    projectStatus: project?.status || null,
    totalEstimatedHours: project?.totalEstimatedHours ?? null,
    totalActualHours: project?.totalActualHours ?? null,
  };
}

function collectTrees(issues: Issue[], issueSorts: IssueListSort[]): TreeUnit[] {
  const byProject = new Map<number, Issue[]>();
  for (const issue of issues) {
    const list = byProject.get(issue.projectId) ?? [];
    list.push(issue);
    byProject.set(issue.projectId, list);
  }
  const trees: TreeUnit[] = [];
  for (const [projectId, projectIssues] of byProject) {
    const ordered = orderIssuesHierarchically(projectIssues, issueSorts);
    let current: TreeUnit | null = null;
    for (const item of ordered) {
      if (item.depth === 0 || !current) {
        current = { projectId, root: item.issue, ordered: [item] };
        trees.push(current);
      } else {
        current.ordered.push(item);
      }
    }
  }
  return trees;
}

function effectiveIssueSorts(sorts: IssueListSort[]): IssueListSort[] {
  return sorts.length > 0 ? sorts : [{ key: 'id', direction: 'asc' }];
}

function compareTrees(a: TreeUnit, b: TreeUnit, issueSorts: IssueListSort[]): number {
  return compareIssuesBySorts(a.root, b.root, effectiveIssueSorts(issueSorts));
}

function assigneeBuckets(issue: Issue): GroupBucket[] {
  const buckets: GroupBucket[] = [];
  if (issue.assignedToGroup) {
    buckets.push({
      id: `g:${issue.assignedToGroup.id}`,
      label: issue.assignedToGroup.name,
      empty: false,
      position: 0,
    });
  } else if (issue.assignedToGroupId != null) {
    buckets.push({
      id: `g:${issue.assignedToGroupId}`,
      label: `グループ ${issue.assignedToGroupId}`,
      empty: false,
      position: 0,
    });
  }
  for (const user of issueAssigneeUsers(issue)) {
    buckets.push({
      id: `u:${user.id}`,
      label: `${user.lastName} ${user.firstName}`,
      empty: false,
      position: 0,
    });
  }
  if (buckets.length === 0) {
    buckets.push({ id: 'unassigned', label: '未割当', empty: true, position: 0 });
  }
  return buckets;
}

function bucketsFor(issue: Issue, key: string): GroupBucket[] {
  if (key === 'assignee') return assigneeBuckets(issue);
  if (key === 'status') {
    return [
      {
        id: `s:${issue.statusId}`,
        label: issue.status?.name ?? `ステータス ${issue.statusId}`,
        empty: false,
        position: issue.status?.position ?? 0,
      },
    ];
  }
  if (key === 'tracker') {
    return [
      {
        id: `t:${issue.trackerId}`,
        label: issue.tracker?.name ?? `トラッカー ${issue.trackerId}`,
        empty: false,
        position: issue.tracker?.position ?? 0,
      },
    ];
  }
  if (key === 'priority') {
    return [
      {
        id: `p:${issue.priorityId}`,
        label: issue.priority?.name ?? `優先度 ${issue.priorityId}`,
        empty: false,
        position: issue.priority?.position ?? 0,
      },
    ];
  }
  return [{ id: 'all', label: '', empty: false, position: 0 }];
}

function compareBuckets(a: GroupBucket, b: GroupBucket, sort: DisplaySort): number {
  const dir = sort.direction === 'asc' ? 1 : -1;
  if (a.empty !== b.empty) {
    const placement = sort.emptyPlacement === 'first' ? 'first' : 'last';
    if (a.empty) return placement === 'last' ? 1 : -1;
    return placement === 'last' ? -1 : 1;
  }
  if (sort.key === 'assignee') {
    return a.label.localeCompare(b.label, 'ja') * dir;
  }
  const pos = a.position - b.position;
  if (pos !== 0) return pos * dir;
  return a.label.localeCompare(b.label, 'ja') * dir;
}

function projectRowFrom(
  project: Project | undefined,
  projectId: number,
  ordered: GanttTimeOrderedIssue[],
  depth: number,
  hasChildren: boolean,
  rowKey: string,
  hoursFromDisplayedIssues: boolean,
  fallbackName?: string,
): GanttTimeProjectRow {
  const meta = projectMeta(project, projectId, fallbackName);
  return {
    type: 'project',
    rowKey,
    ...meta,
    hoursFromDisplayedIssues,
    totalEstimatedHours: hoursFromDisplayedIssues ? null : meta.totalEstimatedHours,
    totalActualHours: hoursFromDisplayedIssues ? null : meta.totalActualHours,
    issues: ordered,
    depth,
    hasChildren,
  };
}

function stubProject(id: number, name: string, companyName: string | null, dueDate: string | null): Project {
  return {
    id,
    name,
    identifier: '',
    status: 'active',
    dueDate,
    company: companyName ? { id: 0, name: companyName } : null,
    createdAt: '',
    _count: { issues: 0 },
  };
}

function emitProjectTreeRows(args: {
  projects: Project[];
  treesByProject: Map<number, TreeUnit[]>;
  projectSorts: ProjectListSort[];
  issueSorts: IssueListSort[];
  collapsedKeys: Set<string>;
  keyPrefix: string;
  hoursFromDisplayedIssues: boolean;
  keepEmpty: boolean;
}): GanttTimeProjectRow[] {
  const {
    projects,
    treesByProject,
    projectSorts,
    issueSorts,
    collapsedKeys,
    keyPrefix,
    hoursFromDisplayedIssues,
    keepEmpty,
  } = args;

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const ids = new Set<number>();
  for (const p of projects) ids.add(p.id);
  for (const pid of treesByProject.keys()) ids.add(pid);

  let visibleProjects = projects.filter((p) => ids.has(p.id));
  if (!keepEmpty) {
    const idsWithIssues = new Set(
      [...treesByProject.entries()].filter(([, trees]) => trees.length > 0).map(([id]) => id),
    );
    visibleProjects = visibleProjects.filter((p) => idsWithIssues.has(p.id));
    for (const id of idsWithIssues) {
      if (!visibleProjects.some((p) => p.id === id)) {
        const trees = treesByProject.get(id) ?? [];
        const sample = trees[0]?.root;
        visibleProjects.push(
          stubProject(
            id,
            sample?.project?.name || `Project ${id}`,
            sample?.project?.company?.name ?? null,
            null,
          ),
        );
      }
    }
  } else {
    for (const id of treesByProject.keys()) {
      if (!visibleProjects.some((p) => p.id === id) && !projectById.has(id)) {
        const sample = treesByProject.get(id)?.[0]?.root;
        visibleProjects.push(
          stubProject(
            id,
            sample?.project?.name || `Project ${id}`,
            sample?.project?.company?.name ?? null,
            null,
          ),
        );
      }
    }
  }

  const visibleIds = new Set(visibleProjects.map((p) => p.id));
  const childrenMap = new Map<number, number[]>();
  for (const project of visibleProjects) {
    if (project.parentId != null && visibleIds.has(project.parentId)) {
      const list = childrenMap.get(project.parentId) ?? [];
      list.push(project.id);
      childrenMap.set(project.parentId, list);
    }
  }

  const roots = sortSiblingProjects(
    visibleProjects.filter((p) => p.parentId == null || !visibleIds.has(p.parentId)),
    projectSorts,
  );

  const rows: GanttTimeProjectRow[] = [];
  const visited = new Set<number>();

  const orderedIssuesFor = (projectId: number): GanttTimeOrderedIssue[] => {
    const trees = [...(treesByProject.get(projectId) ?? [])].sort((a, b) =>
      compareTrees(a, b, issueSorts),
    );
    return trees.flatMap((t) => t.ordered);
  };

  const visit = (project: Project, depth: number, ancestorCollapsed: boolean) => {
    if (visited.has(project.id)) return;
    visited.add(project.id);
    const rowKey = `${keyPrefix}p:${project.id}`;
    const ordered = orderedIssuesFor(project.id);
    const childIds = sortSiblingProjects(
      (childrenMap.get(project.id) ?? [])
        .map((id) => visibleProjects.find((p) => p.id === id))
        .filter((p): p is Project => !!p),
      projectSorts,
    ).map((p) => p.id);
    const hasChildren = childIds.length > 0 || ordered.length > 0;
    if (!ancestorCollapsed) {
      rows.push(
        projectRowFrom(
          projectById.get(project.id) ?? project,
          project.id,
          ordered,
          depth,
          hasChildren,
          rowKey,
          hoursFromDisplayedIssues,
          project.name,
        ),
      );
    }
    const isCollapsed = collapsedKeys.has(rowKey);
    for (const childId of childIds) {
      const child = visibleProjects.find((p) => p.id === childId);
      if (child) visit(child, depth + 1, ancestorCollapsed || isCollapsed);
    }
  };

  roots.forEach((root) => visit(root, 0, false));
  visibleProjects.forEach((p) => {
    if (!visited.has(p.id)) visit(p, 0, false);
  });
  return rows;
}

function buildProjectFirstRows(args: {
  projects: Project[];
  issues: Issue[];
  displaySort: DisplaySort[];
  showEmptyProjects: boolean;
  collapsedKeys: Set<string>;
}): GanttTimeDisplayRow[] {
  const projectSorts = projectSortsFromDisplay(args.displaySort);
  const issueSorts = issueSortsFromDisplay(args.displaySort);
  const trees = collectTrees(args.issues, issueSorts);
  const treesByProject = new Map<number, TreeUnit[]>();
  for (const tree of trees) {
    const list = treesByProject.get(tree.projectId) ?? [];
    list.push(tree);
    treesByProject.set(tree.projectId, list);
  }

  let projects = args.projects;
  if (!args.showEmptyProjects) {
    const idsWithIssues = new Set(args.issues.map((i) => i.projectId));
    projects = filterProjectsKeepingAncestorsOfTicketed(args.projects, idsWithIssues);
  }

  return emitProjectTreeRows({
    projects,
    treesByProject,
    projectSorts,
    issueSorts,
    collapsedKeys: args.collapsedKeys,
    keyPrefix: '',
    hoursFromDisplayedIssues: false,
    keepEmpty: args.showEmptyProjects,
  });
}

type Partition = {
  path: { id: string; label: string }[];
  trees: TreeUnit[];
};

function partitionTrees(trees: TreeUnit[], groupSorts: DisplaySort[]): Partition[] {
  let parts: Partition[] = [{ path: [], trees }];
  for (const sort of groupSorts) {
    const next: Partition[] = [];
    for (const part of parts) {
      const buckets = new Map<string, { bucket: GroupBucket; trees: TreeUnit[] }>();
      for (const tree of part.trees) {
        for (const bucket of bucketsFor(tree.root, sort.key)) {
          const existing = buckets.get(bucket.id);
          if (existing) existing.trees.push(tree);
          else buckets.set(bucket.id, { bucket, trees: [tree] });
        }
      }
      const ordered = [...buckets.values()].sort((a, b) =>
        compareBuckets(a.bucket, b.bucket, sort),
      );
      for (const item of ordered) {
        next.push({
          path: [...part.path, { id: item.bucket.id, label: item.bucket.label }],
          trees: item.trees,
        });
      }
    }
    parts = next;
  }
  return parts;
}

function buildGroupedRows(args: {
  projects: Project[];
  issues: Issue[];
  displaySort: DisplaySort[];
  collapsedKeys: Set<string>;
  groupSorts: DisplaySort[];
}): GanttTimeDisplayRow[] {
  const projectSorts = projectSortsFromDisplay(args.displaySort);
  const issueSorts = issueSortsFromDisplay(args.displaySort);
  const trees = collectTrees(args.issues, issueSorts);
  const parts = partitionTrees(trees, args.groupSorts);
  const rows: GanttTimeDisplayRow[] = [];
  let prevPath: string[] = [];

  for (const part of parts) {
    const prefix = part.path.map((p) => p.id).join('/') + '/';
    part.path.forEach((step, index) => {
      if (prevPath[index] === step.id) return;
      rows.push({
        type: 'heading',
        rowKey: `h:${part.path
          .slice(0, index + 1)
          .map((p) => p.id)
          .join('/')}`,
        label: step.label,
        depth: index,
      });
    });
    prevPath = part.path.map((p) => p.id);

    const treesByProject = new Map<number, TreeUnit[]>();
    for (const tree of part.trees) {
      const list = treesByProject.get(tree.projectId) ?? [];
      list.push(tree);
      treesByProject.set(tree.projectId, list);
    }
    const projectRows = emitProjectTreeRows({
      projects: args.projects,
      treesByProject,
      projectSorts,
      issueSorts,
      collapsedKeys: args.collapsedKeys,
      keyPrefix: prefix,
      hoursFromDisplayedIssues: true,
      keepEmpty: false,
    }).map((row) => ({ ...row, depth: row.depth + part.path.length }));
    rows.push(...projectRows);
  }
  return rows;
}

function compareTreesWithProjects(
  a: TreeUnit,
  b: TreeUnit,
  displaySort: DisplaySort[],
  projectById: Map<number, Project>,
): number {
  const issueSorts = issueSortsFromDisplay(displaySort);
  const projectSorts = projectSortsFromDisplay(displaySort);
  for (const sort of displaySort) {
    if (sort.scope === 'issue') {
      const issueSort: IssueListSort = {
        key: sort.key as IssueListSort['key'],
        direction: sort.direction,
        ...(sort.emptyPlacement ? { emptyPlacement: sort.emptyPlacement } : {}),
      };
      const cmp =
        issueSort.key === 'id'
          ? compareIssuesBySorts(a.root, b.root, [issueSort])
          : compareIssuesBySorts({ ...a.root, id: 0 }, { ...b.root, id: 0 }, [issueSort]);
      if (cmp !== 0) return cmp;
    } else {
      const pa = projectById.get(a.projectId);
      const pb = projectById.get(b.projectId);
      if (pa && pb && pa.id !== pb.id) {
        const oneSort: ProjectListSort[] = [
          {
            key: sort.key as ProjectListSort['key'],
            direction: sort.direction,
            ...(sort.emptyPlacement ? { emptyPlacement: sort.emptyPlacement } : {}),
          },
        ];
        const ab = sortSiblingProjects([pa, pb], oneSort);
        const ba = sortSiblingProjects([pb, pa], oneSort);
        if (ab[0].id === ba[0].id) return ab[0].id === pa.id ? -1 : 1;
      } else if (!pa || !pb) {
        if (a.projectId !== b.projectId) return a.projectId - b.projectId;
      }
    }
  }
  const fallback = compareTrees(a, b, issueSorts);
  if (fallback !== 0) return fallback;
  return a.projectId - b.projectId || a.root.id - b.root.id;
}

function buildFollowRows(args: {
  projects: Project[];
  issues: Issue[];
  displaySort: DisplaySort[];
  collapsedKeys: Set<string>;
}): GanttTimeDisplayRow[] {
  const issueSorts = issueSortsFromDisplay(args.displaySort);
  const trees = collectTrees(args.issues, issueSorts);
  const projectById = new Map(args.projects.map((p) => [p.id, p]));
  trees.sort((a, b) => compareTreesWithProjects(a, b, args.displaySort, projectById));

  const rows: GanttTimeDisplayRow[] = [];
  let current: GanttTimeProjectRow | null = null;
  let occurrence = 0;

  const flush = () => {
    if (!current) return;
    current.hasChildren = current.issues.length > 0;
    rows.push(current);
    current = null;
  };

  for (const tree of trees) {
    if (!current || current.projectId !== tree.projectId) {
      flush();
      occurrence += 1;
      const project = projectById.get(tree.projectId);
      const rowKey = `f:${occurrence}:p:${tree.projectId}`;
      current = projectRowFrom(
        project,
        tree.projectId,
        [],
        0,
        true,
        rowKey,
        true,
        tree.root.project?.name,
      );
      if (!project && tree.root.project?.company?.name) {
        current.companyName = tree.root.project.company.name;
      }
    }
    current.issues.push(...tree.ordered);
  }
  flush();
  return rows;
}

export function buildGanttTimeDisplayRows(args: {
  projects: Project[];
  issues: Issue[];
  displaySort: DisplaySort[];
  showEmptyProjects: boolean;
  collapsedKeys: Set<string>;
}): GanttTimeDisplayRow[] {
  const sorts = args.displaySort.length > 0 ? args.displaySort : [];
  if (!isTicketFirstDisplaySort(sorts)) {
    return buildProjectFirstRows({ ...args, displaySort: sorts });
  }
  const groupSorts = leadingGroupableIssueSorts(sorts);
  if (groupSorts.length > 0) {
    return buildGroupedRows({ ...args, displaySort: sorts, groupSorts });
  }
  return buildFollowRows({ ...args, displaySort: sorts });
}

export function uniqueProjectCount(rows: GanttTimeDisplayRow[]): number {
  return new Set(rows.filter((r): r is GanttTimeProjectRow => r.type === 'project').map((r) => r.projectId))
    .size;
}

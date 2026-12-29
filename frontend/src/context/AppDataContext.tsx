import { createContext, useContext, useState, type ReactNode } from 'react';
import {
  MOCK_CATALOGUE,
  MOCK_ORGS,
  MOCK_PROJECTS,
  MOCK_ROOMS,
  MOCK_SESSIONS,
  MOCK_SHARE_LINKS,
} from '../api/mockData';
import type {
  AdminOrg,
  CatalogueItem,
  ConceptVersion,
  Project,
  Room,
  Session,
  ShareLink,
} from '../types';

interface AppDataContextValue {
  projects: Project[];
  rooms: Room[];
  sessions: Session[];
  shareLinks: Record<string, ShareLink>;
  orgs: AdminOrg[];
  catalogue: CatalogueItem[];
  creditsRemaining: number;
  addProject: (project: Omit<Project, 'id' | 'createdAt'>) => Project;
  addRoom: (room: Omit<Room, 'id'>) => Room;
  createSession: (session: Session) => void;
  updateSession: (sessionId: string, updater: (prev: Session) => Session) => void;
  consumeCredit: () => boolean;
  createShareLink: (sessionId: string, concept: ConceptVersion) => ShareLink | null;
  revokeShareLink: (token: string) => void;
  toggleCatalogueApproval: (id: string) => void;
}

const AppDataContext = createContext<AppDataContextValue | undefined>(undefined);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>(MOCK_PROJECTS);
  const [rooms, setRooms] = useState<Room[]>(MOCK_ROOMS);
  const [sessions, setSessions] = useState<Session[]>(MOCK_SESSIONS);
  const [shareLinks, setShareLinks] = useState<Record<string, ShareLink>>(MOCK_SHARE_LINKS);
  const [orgs] = useState<AdminOrg[]>(MOCK_ORGS);
  const [catalogue, setCatalogue] = useState<CatalogueItem[]>(MOCK_CATALOGUE);
  const [creditsRemaining, setCreditsRemaining] = useState<number>(18);

  const addProject: AppDataContextValue['addProject'] = (input) => {
    const newProj: Project = {
      ...input,
      id: `proj-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [newProj, ...prev]);
    return newProj;
  };

  const addRoom: AppDataContextValue['addRoom'] = (input) => {
    const newRoom: Room = { ...input, id: `room-${Date.now()}` };
    setRooms((prev) => [newRoom, ...prev]);
    return newRoom;
  };

  const createSession = (session: Session) => {
    setSessions((prev) => [session, ...prev]);
  };

  const updateSession: AppDataContextValue['updateSession'] = (sessionId, updater) => {
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? updater(s) : s)));
  };

  const consumeCredit = () => {
    if (creditsRemaining <= 0) return false;
    setCreditsRemaining((c) => c - 1);
    return true;
  };

  const createShareLink: AppDataContextValue['createShareLink'] = (sessionId, concept) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return null;
    const project = projects.find((p) => p.id === session.projectId);
    const room = rooms.find((r) => r.id === session.roomId);
    const token = `share-${sessionId.slice(-4)}-${Date.now().toString(36)}`;
    const link: ShareLink = {
      token,
      sessionId,
      projectName: project?.name ?? 'SpaceReviz Project',
      unitRef: room ? `${room.unitRef} — ${room.name}` : session.title,
      concept,
      brief: session.brief,
      expiresAt: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      revoked: false,
      questions: [],
    };
    setShareLinks((prev) => ({ ...prev, [token]: link }));
    return link;
  };

  const revokeShareLink = (token: string) => {
    setShareLinks((prev) =>
      prev[token] ? { ...prev, [token]: { ...prev[token], revoked: true } } : prev,
    );
  };

  const toggleCatalogueApproval = (id: string) => {
    setCatalogue((prev) =>
      prev.map((item) => (item.id === id ? { ...item, approved: !item.approved } : item)),
    );
  };

  return (
    <AppDataContext.Provider
      value={{
        projects,
        rooms,
        sessions,
        shareLinks,
        orgs,
        catalogue,
        creditsRemaining,
        addProject,
        addRoom,
        createSession,
        updateSession,
        consumeCredit,
        createShareLink,
        revokeShareLink,
        toggleCatalogueApproval,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}

export interface Campus {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Block {
  id: string;
  campusId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Floor {
  id: string;
  blockId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Room {
  id: string;
  floorId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceCategory {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocationSelectionValue {
  campusId: string;
  blockId: string | null;
  floorId: string | null;
  roomId: string | null;
  additionalLocationDetails: string;
  categoryId?: string;
}

export interface ValidatedLocationHierarchy {
  campus: {
    id: string;
    name: string;
    code: string;
  };
  block: {
    id: string;
    campusId: string;
    name: string;
  } | null;
  floor: {
    id: string;
    blockId: string;
    name: string;
  } | null;
  room: {
    id: string;
    floorId: string;
    name: string;
  } | null;
  additionalLocationDetails: string | null;
}


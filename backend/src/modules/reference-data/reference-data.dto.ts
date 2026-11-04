export interface CampusDto {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BlockDto {
  id: string;
  campusId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FloorDto {
  id: string;
  blockId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoomDto {
  id: string;
  floorId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceCategoryDto {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ValidatedLocationHierarchyDto {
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

export function toCampusDto(row: {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): CampusDto {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toBlockDto(row: {
  id: string;
  campusId: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): BlockDto {
  return {
    id: row.id,
    campusId: row.campusId,
    name: row.name,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toFloorDto(row: {
  id: string;
  blockId: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): FloorDto {
  return {
    id: row.id,
    blockId: row.blockId,
    name: row.name,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toRoomDto(row: {
  id: string;
  floorId: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): RoomDto {
  return {
    id: row.id,
    floorId: row.floorId,
    name: row.name,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toMaintenanceCategoryDto(row: {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): MaintenanceCategoryDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}


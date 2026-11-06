import React, { useEffect, useId, useState } from "react";
import {
  fetchBlockFloors,
  fetchCampusBlocks,
  fetchCampuses,
  fetchCategories,
  fetchFloorRooms
} from "../../lib/api";
import type {
  Block,
  Campus,
  Floor,
  LocationSelectionValue,
  MaintenanceCategory,
  Room
} from "../../types/reference-data";

export interface LocationSelectorProps {
  value: LocationSelectionValue;
  onChange: (next: LocationSelectionValue) => void;
  showCategorySelect?: boolean;
  refreshTrigger?: number;
}

export const LocationSelector: React.FC<LocationSelectorProps> = ({
  value,
  onChange,
  showCategorySelect = true,
  refreshTrigger = 0
}) => {
  const baseId = useId();
  const campusInputId = `${baseId}-campus`;
  const blockInputId = `${baseId}-block`;
  const floorInputId = `${baseId}-floor`;
  const roomInputId = `${baseId}-room`;
  const detailsInputId = `${baseId}-details`;
  const categoryInputId = `${baseId}-category`;

  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [categories, setCategories] = useState<MaintenanceCategory[]>([]);

  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [loadingBlocks, setLoadingBlocks] = useState<boolean>(false);
  const [loadingFloors, setLoadingFloors] = useState<boolean>(false);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Load campuses & categories
  useEffect(() => {
    let ignore = false;

    async function loadInitialReferenceData() {
      setLoadingInitial(true);
      setLoadError(null);
      try {
        const [campusList, categoryList] = await Promise.all([
          fetchCampuses(false),
          showCategorySelect ? fetchCategories(false) : Promise.resolve([])
        ]);
        if (ignore) return;
        setCampuses(campusList);
        setCategories(categoryList);

        const nextCampusId =
          value.campusId && campusList.some((c) => c.id === value.campusId)
            ? value.campusId
            : campusList[0]?.id ?? "";

        const nextCategoryId =
          value.categoryId &&
          categoryList.some((c) => c.id === value.categoryId)
            ? value.categoryId
            : categoryList[0]?.id ?? "";

        if (
          nextCampusId !== value.campusId ||
          nextCategoryId !== value.categoryId
        ) {
          onChange({
            ...value,
            campusId: nextCampusId,
            blockId: nextCampusId === value.campusId ? value.blockId : null,
            floorId: nextCampusId === value.campusId ? value.floorId : null,
            roomId: nextCampusId === value.campusId ? value.roomId : null,
            categoryId: nextCategoryId
          });
        }
      } catch (err: unknown) {
        if (!ignore) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Failed to load reference data"
          );
        }
      } finally {
        if (!ignore) {
          setLoadingInitial(false);
        }
      }
    }

    void loadInitialReferenceData();

    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger, showCategorySelect]);

  // Load blocks when campus changes
  useEffect(() => {
    let ignore = false;

    async function loadBlocksForCampus() {
      if (!value.campusId) {
        setBlocks([]);
        return;
      }
      setLoadingBlocks(true);
      try {
        const blockList = await fetchCampusBlocks(value.campusId, false);
        if (!ignore) {
          setBlocks(blockList);
        }
      } catch {
        if (!ignore) {
          setBlocks([]);
        }
      } finally {
        if (!ignore) {
          setLoadingBlocks(false);
        }
      }
    }

    void loadBlocksForCampus();

    return () => {
      ignore = true;
    };
  }, [value.campusId, refreshTrigger]);

  // Load floors when block changes
  useEffect(() => {
    let ignore = false;

    async function loadFloorsForBlock() {
      if (!value.blockId) {
        setFloors([]);
        return;
      }
      setLoadingFloors(true);
      try {
        const floorList = await fetchBlockFloors(value.blockId, false);
        if (!ignore) {
          setFloors(floorList);
        }
      } catch {
        if (!ignore) {
          setFloors([]);
        }
      } finally {
        if (!ignore) {
          setLoadingFloors(false);
        }
      }
    }

    void loadFloorsForBlock();

    return () => {
      ignore = true;
    };
  }, [value.blockId, refreshTrigger]);

  // Load rooms when floor changes
  useEffect(() => {
    let ignore = false;

    async function loadRoomsForFloor() {
      if (!value.floorId) {
        setRooms([]);
        return;
      }
      setLoadingRooms(true);
      try {
        const roomList = await fetchFloorRooms(value.floorId, false);
        if (!ignore) {
          setRooms(roomList);
        }
      } catch {
        if (!ignore) {
          setRooms([]);
        }
      } finally {
        if (!ignore) {
          setLoadingRooms(false);
        }
      }
    }

    void loadRoomsForFloor();

    return () => {
      ignore = true;
    };
  }, [value.floorId, refreshTrigger]);

  const handleCampusChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextCampusId = e.target.value;
    onChange({
      ...value,
      campusId: nextCampusId,
      blockId: null,
      floorId: null,
      roomId: null
    });
  };

  const handleBlockChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextBlockId = e.target.value || null;
    onChange({
      ...value,
      blockId: nextBlockId,
      floorId: null,
      roomId: null
    });
  };

  const handleFloorChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextFloorId = e.target.value || null;
    onChange({
      ...value,
      floorId: nextFloorId,
      roomId: null
    });
  };

  const handleRoomChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextRoomId = e.target.value || null;
    onChange({
      ...value,
      roomId: nextRoomId
    });
  };

  return (
    <fieldset className="space-y-5">
      <legend className="text-base font-semibold text-slate-900">
        Location Hierarchy &amp; Category Selection
      </legend>

      {loadError && (
        <div
          role="alert"
          aria-live="polite"
          className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm"
        >
          {loadError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {showCategorySelect && (
          <div>
            <label
              htmlFor={categoryInputId}
              className="block text-sm font-medium text-slate-800 mb-1"
            >
              Maintenance Category <span className="text-rose-600">*</span>
            </label>
            <select
              id={categoryInputId}
              name="categoryId"
              value={value.categoryId ?? ""}
              onChange={(e) =>
                onChange({ ...value, categoryId: e.target.value })
              }
              disabled={loadingInitial}
              aria-describedby={`${categoryInputId}-help`}
              required
              className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {categories.length === 0 ? (
                <option value="">No active categories</option>
              ) : (
                categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))
              )}
            </select>
            <p
              id={`${categoryInputId}-help`}
              className="mt-1 text-xs text-slate-500"
            >
              Select the type of maintenance work needed.
            </p>
          </div>
        )}

        <div>
          <label
            htmlFor={campusInputId}
            className="block text-sm font-medium text-slate-800 mb-1"
          >
            Campus <span className="text-rose-600">*</span>
          </label>
          <select
            id={campusInputId}
            name="campusId"
            value={value.campusId}
            onChange={handleCampusChange}
            disabled={loadingInitial}
            aria-describedby={`${campusInputId}-help`}
            required
            className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {campuses.length === 0 ? (
              <option value="">No active campuses</option>
            ) : (
              campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))
            )}
          </select>
          <p id={`${campusInputId}-help`} className="mt-1 text-xs text-slate-500">
            Required root level of the campus hierarchy.
          </p>
        </div>

        <div>
          <label
            htmlFor={blockInputId}
            className="block text-sm font-medium text-slate-800 mb-1"
          >
            Block <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <select
            id={blockInputId}
            name="blockId"
            value={value.blockId ?? ""}
            onChange={handleBlockChange}
            disabled={!value.campusId || loadingBlocks}
            aria-describedby={`${blockInputId}-help`}
            className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-100"
          >
            <option value="">
              {loadingBlocks
                ? "Loading blocks..."
                : blocks.length === 0
                ? "No specific block / Campus-wide or outdoor area"
                : "No specific block (Outdoor / Campus-wide)"}
            </option>
            {blocks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <p id={`${blockInputId}-help`} className="mt-1 text-xs text-slate-500">
            Leave blank for outdoor areas, walkways, or campus-wide facilities.
          </p>
        </div>

        <div>
          <label
            htmlFor={floorInputId}
            className="block text-sm font-medium text-slate-800 mb-1"
          >
            Floor <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <select
            id={floorInputId}
            name="floorId"
            value={value.floorId ?? ""}
            onChange={handleFloorChange}
            disabled={!value.blockId || loadingFloors}
            aria-describedby={`${floorInputId}-help`}
            className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-100"
          >
            <option value="">
              {!value.blockId
                ? "Select a block first (optional)"
                : loadingFloors
                ? "Loading floors..."
                : "No specific floor (Block-wide / Entrance / Stairwell)"}
            </option>
            {floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <p id={`${floorInputId}-help`} className="mt-1 text-xs text-slate-500">
            Select a floor if the issue is on a specific level of the block.
          </p>
        </div>

        <div>
          <label
            htmlFor={roomInputId}
            className="block text-sm font-medium text-slate-800 mb-1"
          >
            Room / Classroom{" "}
            <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <select
            id={roomInputId}
            name="roomId"
            value={value.roomId ?? ""}
            onChange={handleRoomChange}
            disabled={!value.floorId || loadingRooms}
            aria-describedby={`${roomInputId}-help`}
            className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-100"
          >
            <option value="">
              {!value.floorId
                ? "Select a floor first (optional)"
                : loadingRooms
                ? "Loading rooms..."
                : "No classroom / Common area (Corridor, Toilet, Shared Space)"}
            </option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <p id={`${roomInputId}-help`} className="mt-1 text-xs text-slate-500">
            Not required for corridors, toilets, outdoor areas, or shared spaces.
          </p>
        </div>

        <div>
          <label
            htmlFor={detailsInputId}
            className="block text-sm font-medium text-slate-800 mb-1"
          >
            Additional Location Details{" "}
            <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <input
            id={detailsInputId}
            name="additionalLocationDetails"
            type="text"
            maxLength={500}
            value={value.additionalLocationDetails}
            onChange={(e) =>
              onChange({ ...value, additionalLocationDetails: e.target.value })
            }
            placeholder="e.g., Main corridor near east stairwell, 2nd floor toilet, outdoor courtyard"
            aria-describedby={`${detailsInputId}-help`}
            className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
          <p id={`${detailsInputId}-help`} className="mt-1 text-xs text-slate-500">
            Describe common areas (corridors, toilets, outdoor areas, shared spaces) or landmarks.
          </p>
        </div>
      </div>
    </fieldset>
  );
};


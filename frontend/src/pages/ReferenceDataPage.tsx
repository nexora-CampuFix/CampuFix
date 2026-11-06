import React, { useEffect, useId, useState } from "react";
import { useAuth } from "../features/auth/AuthContext";
import { LocationSelector } from "../features/reference-data/LocationSelector";
import {
  createBlockRecord,
  createCampusRecord,
  createCategoryRecord,
  createFloorRecord,
  createRoomRecord,
  fetchBlockFloors,
  fetchCampusBlocks,
  fetchCampuses,
  fetchCategories,
  fetchFloorRooms,
  updateBlockRecord,
  updateCampusRecord,
  updateCategoryRecord,
  updateFloorRecord,
  updateRoomRecord,
  validateLocationSelection
} from "../lib/api";
import type {
  Block,
  Campus,
  Floor,
  LocationSelectionValue,
  MaintenanceCategory,
  Room,
  ValidatedLocationHierarchy
} from "../types/reference-data";

export const ReferenceDataPage: React.FC = () => {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "ADMIN";
  const formId = useId();

  const [selection, setSelection] = useState<LocationSelectionValue>({
    campusId: "",
    blockId: null,
    floorId: null,
    roomId: null,
    additionalLocationDetails: "",
    categoryId: ""
  });

  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [validating, setValidating] = useState(false);
  const [validatedResult, setValidatedResult] =
    useState<ValidatedLocationHierarchy | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Admin state
  const [adminCampuses, setAdminCampuses] = useState<Campus[]>([]);
  const [adminCategories, setAdminCategories] = useState<MaintenanceCategory[]>(
    []
  );
  const [selectedAdminCampusId, setSelectedAdminCampusId] = useState("");
  const [adminBlocks, setAdminBlocks] = useState<Block[]>([]);
  const [selectedAdminBlockId, setSelectedAdminBlockId] = useState("");
  const [adminFloors, setAdminFloors] = useState<Floor[]>([]);
  const [selectedAdminFloorId, setSelectedAdminFloorId] = useState("");
  const [adminRooms, setAdminRooms] = useState<Room[]>([]);

  const [newCampusName, setNewCampusName] = useState("");
  const [newCampusCode, setNewCampusCode] = useState("");
  const [newBlockName, setNewBlockName] = useState("");
  const [newFloorName, setNewFloorName] = useState("");
  const [newRoomName, setNewRoomName] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDesc, setNewCategoryDesc] = useState("");

  const [adminActionBusy, setAdminActionBusy] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let ignore = false;

    Promise.all([fetchCampuses(true), fetchCategories(true)])
      .then(([campusList, categoryList]) => {
        if (ignore) return;
        setAdminCampuses(campusList);
        setAdminCategories(categoryList);
        setSelectedAdminCampusId((prev) => prev || campusList[0]?.id || "");
      })
      .catch((err: unknown) => {
        if (!ignore) {
          setAdminError(
            err instanceof Error
              ? err.message
              : "Failed to load admin reference data"
          );
        }
      });

    return () => {
      ignore = true;
    };
  }, [isAdmin, refreshTrigger]);

  useEffect(() => {
    let ignore = false;

    async function loadAdminBlocks() {
      if (!isAdmin || !selectedAdminCampusId) {
        setAdminBlocks([]);
        setSelectedAdminBlockId("");
        return;
      }
      try {
        const list = await fetchCampusBlocks(selectedAdminCampusId, true);
        if (ignore) return;
        setAdminBlocks(list);
        setSelectedAdminBlockId((prev) =>
          list.some((b) => b.id === prev) ? prev : list[0]?.id ?? ""
        );
      } catch {
        if (!ignore) setAdminBlocks([]);
      }
    }

    void loadAdminBlocks();

    return () => {
      ignore = true;
    };
  }, [isAdmin, selectedAdminCampusId, refreshTrigger]);

  useEffect(() => {
    let ignore = false;

    async function loadAdminFloors() {
      if (!isAdmin || !selectedAdminBlockId) {
        setAdminFloors([]);
        setSelectedAdminFloorId("");
        return;
      }
      try {
        const list = await fetchBlockFloors(selectedAdminBlockId, true);
        if (ignore) return;
        setAdminFloors(list);
        setSelectedAdminFloorId((prev) =>
          list.some((f) => f.id === prev) ? prev : list[0]?.id ?? ""
        );
      } catch {
        if (!ignore) setAdminFloors([]);
      }
    }

    void loadAdminFloors();

    return () => {
      ignore = true;
    };
  }, [isAdmin, selectedAdminBlockId, refreshTrigger]);

  useEffect(() => {
    let ignore = false;

    async function loadAdminRooms() {
      if (!isAdmin || !selectedAdminFloorId) {
        setAdminRooms([]);
        return;
      }
      try {
        const list = await fetchFloorRooms(selectedAdminFloorId, true);
        if (!ignore) setAdminRooms(list);
      } catch {
        if (!ignore) setAdminRooms([]);
      }
    }

    void loadAdminRooms();

    return () => {
      ignore = true;
    };
  }, [isAdmin, selectedAdminFloorId, refreshTrigger]);

  const handleValidateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidating(true);
    setValidationError(null);
    setValidatedResult(null);

    try {
      const res = await validateLocationSelection({
        campusId: selection.campusId,
        blockId: selection.blockId,
        floorId: selection.floorId,
        roomId: selection.roomId,
        additionalLocationDetails: selection.additionalLocationDetails || null
      });
      setValidatedResult(res.location);
    } catch (err: unknown) {
      setValidationError(
        err instanceof Error ? err.message : "Location validation failed"
      );
    } finally {
      setValidating(false);
    }
  };

  const bumpRefresh = (msg: string) => {
    setAdminFeedback(msg);
    setAdminError(null);
    setRefreshTrigger((prev) => prev + 1);
  };

  const handleCreateCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionBusy(true);
    setAdminError(null);
    try {
      const created = await createCampusRecord({
        name: newCampusName,
        code: newCampusCode
      });
      setNewCampusName("");
      setNewCampusCode("");
      bumpRefresh(`Created campus "${created.name}" (${created.code})`);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : "Failed to create campus");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdminCampusId) return;
    setAdminActionBusy(true);
    setAdminError(null);
    try {
      const created = await createBlockRecord(selectedAdminCampusId, {
        name: newBlockName
      });
      setNewBlockName("");
      setSelectedAdminBlockId(created.id);
      bumpRefresh(`Created block "${created.name}"`);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : "Failed to create block");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleCreateFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdminBlockId) return;
    setAdminActionBusy(true);
    setAdminError(null);
    try {
      const created = await createFloorRecord(selectedAdminBlockId, {
        name: newFloorName
      });
      setNewFloorName("");
      setSelectedAdminFloorId(created.id);
      bumpRefresh(`Created floor "${created.name}"`);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : "Failed to create floor");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdminFloorId) return;
    setAdminActionBusy(true);
    setAdminError(null);
    try {
      const created = await createRoomRecord(selectedAdminFloorId, {
        name: newRoomName
      });
      setNewRoomName("");
      bumpRefresh(`Created room "${created.name}"`);
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : "Failed to create room");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionBusy(true);
    setAdminError(null);
    try {
      const created = await createCategoryRecord({
        name: newCategoryName,
        description: newCategoryDesc || null
      });
      setNewCategoryName("");
      setNewCategoryDesc("");
      bumpRefresh(`Created category "${created.name}"`);
    } catch (err: unknown) {
      setAdminError(
        err instanceof Error ? err.message : "Failed to create category"
      );
    } finally {
      setAdminActionBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Campus Location Hierarchy &amp; Reference Data
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Select a campus, optional location hierarchy levels (Block → Floor →
          Room/Classroom), or common-area details (corridors, toilets, outdoor
          areas, shared spaces).
        </p>
      </div>

      {/* Interactive Location Hierarchy Selector & Validator */}
      <form
        onSubmit={(e) => void handleValidateSubmit(e)}
        className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-6"
      >
        <LocationSelector
          value={selection}
          onChange={(next) => {
            setSelection(next);
            setValidationError(null);
          }}
          showCategorySelect={true}
          refreshTrigger={refreshTrigger}
        />

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <p className="text-xs text-slate-500">
            Validates parent-child consistency via{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded">
              POST /api/v1/locations/validate
            </code>
          </p>
          <button
            type="submit"
            disabled={validating}
            className="inline-flex items-center justify-center min-h-12 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-base font-medium rounded-md shadow-sm disabled:opacity-50"
          >
            {validating ? "Validating Location..." : "Verify Selected Location"}
          </button>
        </div>

        <div aria-live="polite">
          {validationError && (
            <div
              role="alert"
              className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm"
            >
              <strong>Location Validation Error:</strong> {validationError}
            </div>
          )}

          {validatedResult && (
            <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm space-y-1">
              <div className="font-semibold">
                Valid Location Hierarchy Confirmed
              </div>
              <div>
                <strong>Path:</strong> {validatedResult.campus.name} (
                {validatedResult.campus.code})
                {validatedResult.block ? ` → ${validatedResult.block.name}` : ""}
                {validatedResult.floor ? ` → ${validatedResult.floor.name}` : ""}
                {validatedResult.room
                  ? ` → ${validatedResult.room.name}`
                  : " → (No specific classroom / Common or open area)"}
              </div>
              {validatedResult.additionalLocationDetails && (
                <div>
                  <strong>Additional Details:</strong>{" "}
                  {validatedResult.additionalLocationDetails}
                </div>
              )}
            </div>
          )}
        </div>
      </form>

      {/* Admin-Only Reference Data Management */}
      {isAdmin && (
        <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">
              Administrator Reference Data Management
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Manage campuses, blocks, floors, rooms, and maintenance categories
              (restricted to ADMIN accounts by backend authorization).
            </p>
          </div>

          <div aria-live="polite">
            {adminFeedback && (
              <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                {adminFeedback}
              </div>
            )}
            {adminError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm"
              >
                {adminError}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Campuses Management */}
            <div className="p-4 rounded-md border border-slate-200 bg-slate-50 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
                Campuses ({adminCampuses.length})
              </h3>
              <ul className="space-y-2 text-sm">
                {adminCampuses.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between bg-white px-3 py-2 rounded border border-slate-200"
                  >
                    <span>
                      <strong>{c.name}</strong>{" "}
                      <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                        {c.code}
                      </code>
                    </span>
                    <button
                      type="button"
                      disabled={adminActionBusy}
                      onClick={() =>
                        void updateCampusRecord(c.id, {
                          isActive: !c.isActive
                        }).then((updated) =>
                          bumpRefresh(
                            `Campus "${updated.name}" set to ${
                              updated.isActive ? "Active" : "Inactive"
                            }`
                          )
                        )
                      }
                      className={`text-xs font-semibold px-2.5 py-1 rounded ${
                        c.isActive
                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                      }`}
                    >
                      {c.isActive ? "Active" : "Inactive"}
                    </button>
                  </li>
                ))}
              </ul>

              <form
                onSubmit={(e) => void handleCreateCampus(e)}
                className="space-y-3 pt-2 border-t border-slate-200"
              >
                <div>
                  <label
                    htmlFor={`${formId}-campus-name`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    New Campus Name
                  </label>
                  <input
                    id={`${formId}-campus-name`}
                    name="name"
                    type="text"
                    required
                    value={newCampusName}
                    onChange={(e) => setNewCampusName(e.target.value)}
                    className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${formId}-campus-code`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Campus Code
                  </label>
                  <input
                    id={`${formId}-campus-code`}
                    name="code"
                    type="text"
                    required
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={newCampusCode}
                    onChange={(e) => setNewCampusCode(e.target.value)}
                    className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={adminActionBusy}
                  className="w-full min-h-12 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded"
                >
                  Add Campus
                </button>
              </form>
            </div>

            {/* Maintenance Categories Management */}
            <div className="p-4 rounded-md border border-slate-200 bg-slate-50 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
                Maintenance Categories ({adminCategories.length})
              </h3>
              <ul className="space-y-2 text-sm max-h-48 overflow-y-auto">
                {adminCategories.map((cat) => (
                  <li
                    key={cat.id}
                    className="flex items-center justify-between bg-white px-3 py-2 rounded border border-slate-200"
                  >
                    <div>
                      <div className="font-medium text-slate-900">
                        {cat.name}
                      </div>
                      {cat.description && (
                        <div className="text-xs text-slate-500">
                          {cat.description}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={adminActionBusy}
                      onClick={() =>
                        void updateCategoryRecord(cat.id, {
                          isActive: !cat.isActive
                        }).then((updated) =>
                          bumpRefresh(
                            `Category "${updated.name}" set to ${
                              updated.isActive ? "Active" : "Inactive"
                            }`
                          )
                        )
                      }
                      className={`text-xs font-semibold px-2.5 py-1 rounded ${
                        cat.isActive
                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                      }`}
                    >
                      {cat.isActive ? "Active" : "Inactive"}
                    </button>
                  </li>
                ))}
              </ul>

              <form
                onSubmit={(e) => void handleCreateCategory(e)}
                className="space-y-3 pt-2 border-t border-slate-200"
              >
                <div>
                  <label
                    htmlFor={`${formId}-cat-name`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    New Category Name
                  </label>
                  <input
                    id={`${formId}-cat-name`}
                    name="name"
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${formId}-cat-desc`}
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Description (Optional)
                  </label>
                  <input
                    id={`${formId}-cat-desc`}
                    name="description"
                    type="text"
                    value={newCategoryDesc}
                    onChange={(e) => setNewCategoryDesc(e.target.value)}
                    className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={adminActionBusy}
                  className="w-full min-h-12 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded"
                >
                  Add Category
                </button>
              </form>
            </div>
          </div>

          {/* Hierarchy Builder: Block -> Floor -> Room */}
          <div className="p-4 rounded-md border border-slate-200 bg-slate-50 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
              Location Hierarchy Management (Block → Floor → Room)
            </h3>

            <div>
              <label
                htmlFor={`${formId}-admin-campus`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Target Campus for Block Management
              </label>
              <select
                id={`${formId}-admin-campus`}
                value={selectedAdminCampusId}
                onChange={(e) => setSelectedAdminCampusId(e.target.value)}
                className="w-full sm:w-80 min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white"
              >
                {adminCampuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Blocks */}
              <div className="bg-white p-3 rounded border border-slate-200 space-y-3">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  1. Blocks ({adminBlocks.length})
                </div>
                <select
                  aria-label="Select Block"
                  value={selectedAdminBlockId}
                  onChange={(e) => setSelectedAdminBlockId(e.target.value)}
                  className="w-full min-h-12 px-2.5 py-1.5 text-base rounded border border-slate-300 bg-white"
                >
                  <option value="">-- Select block --</option>
                  {adminBlocks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {!b.isActive ? "(Inactive)" : ""}
                    </option>
                  ))}
                </select>
                {selectedAdminBlockId && (
                  <button
                    type="button"
                    disabled={adminActionBusy}
                    onClick={() => {
                      const blk = adminBlocks.find(
                        (b) => b.id === selectedAdminBlockId
                      );
                      if (!blk) return;
                      void updateBlockRecord(blk.id, {
                        isActive: !blk.isActive
                      }).then((u) =>
                        bumpRefresh(
                          `Block "${u.name}" set to ${
                            u.isActive ? "Active" : "Inactive"
                          }`
                        )
                      );
                    }}
                    className="text-xs text-indigo-700 underline"
                  >
                    Toggle Active Status
                  </button>
                )}
                <form
                  onSubmit={(e) => void handleCreateBlock(e)}
                  className="space-y-2 pt-2 border-t border-slate-100"
                >
                  <label
                    htmlFor={`${formId}-new-block`}
                    className="block text-xs font-medium text-slate-700"
                  >
                    Add Block to Campus
                  </label>
                  <input
                    id={`${formId}-new-block`}
                    name="blockName"
                    type="text"
                    required
                    value={newBlockName}
                    onChange={(e) => setNewBlockName(e.target.value)}
                    className="w-full min-h-12 px-2.5 py-1.5 text-base rounded border border-slate-300"
                  />
                  <button
                    type="submit"
                    disabled={adminActionBusy || !selectedAdminCampusId}
                    className="w-full min-h-12 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded"
                  >
                    Create Block
                  </button>
                </form>
              </div>

              {/* Floors */}
              <div className="bg-white p-3 rounded border border-slate-200 space-y-3">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  2. Floors ({adminFloors.length})
                </div>
                <select
                  aria-label="Select Floor"
                  value={selectedAdminFloorId}
                  onChange={(e) => setSelectedAdminFloorId(e.target.value)}
                  disabled={!selectedAdminBlockId}
                  className="w-full min-h-12 px-2.5 py-1.5 text-base rounded border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  <option value="">-- Select floor --</option>
                  {adminFloors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} {!f.isActive ? "(Inactive)" : ""}
                    </option>
                  ))}
                </select>
                {selectedAdminFloorId && (
                  <button
                    type="button"
                    disabled={adminActionBusy}
                    onClick={() => {
                      const flr = adminFloors.find(
                        (f) => f.id === selectedAdminFloorId
                      );
                      if (!flr) return;
                      void updateFloorRecord(flr.id, {
                        isActive: !flr.isActive
                      }).then((u) =>
                        bumpRefresh(
                          `Floor "${u.name}" set to ${
                            u.isActive ? "Active" : "Inactive"
                          }`
                        )
                      );
                    }}
                    className="text-xs text-indigo-700 underline"
                  >
                    Toggle Active Status
                  </button>
                )}
                <form
                  onSubmit={(e) => void handleCreateFloor(e)}
                  className="space-y-2 pt-2 border-t border-slate-100"
                >
                  <label
                    htmlFor={`${formId}-new-floor`}
                    className="block text-xs font-medium text-slate-700"
                  >
                    Add Floor to Selected Block
                  </label>
                  <input
                    id={`${formId}-new-floor`}
                    name="floorName"
                    type="text"
                    required
                    disabled={!selectedAdminBlockId}
                    value={newFloorName}
                    onChange={(e) => setNewFloorName(e.target.value)}
                    className="w-full min-h-12 px-2.5 py-1.5 text-base rounded border border-slate-300 disabled:bg-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={adminActionBusy || !selectedAdminBlockId}
                    className="w-full min-h-12 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded disabled:opacity-50"
                  >
                    Create Floor
                  </button>
                </form>
              </div>

              {/* Rooms */}
              <div className="bg-white p-3 rounded border border-slate-200 space-y-3">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  3. Rooms ({adminRooms.length})
                </div>
                <ul className="space-y-1 text-xs max-h-28 overflow-y-auto">
                  {adminRooms.length === 0 ? (
                    <li className="text-slate-400">No rooms on selected floor</li>
                  ) : (
                    adminRooms.map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 border border-slate-100"
                      >
                        <span>{r.name}</span>
                        <button
                          type="button"
                          disabled={adminActionBusy}
                          onClick={() =>
                            void updateRoomRecord(r.id, {
                              isActive: !r.isActive
                            }).then((u) =>
                              bumpRefresh(
                                `Room "${u.name}" set to ${
                                  u.isActive ? "Active" : "Inactive"
                                }`
                              )
                            )
                          }
                          className={`px-1.5 py-0.5 rounded ${
                            r.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {r.isActive ? "Active" : "Inactive"}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
                <form
                  onSubmit={(e) => void handleCreateRoom(e)}
                  className="space-y-2 pt-2 border-t border-slate-100"
                >
                  <label
                    htmlFor={`${formId}-new-room`}
                    className="block text-xs font-medium text-slate-700"
                  >
                    Add Room to Selected Floor
                  </label>
                  <input
                    id={`${formId}-new-room`}
                    name="roomName"
                    type="text"
                    required
                    disabled={!selectedAdminFloorId}
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    className="w-full min-h-12 px-2.5 py-1.5 text-base rounded border border-slate-300 disabled:bg-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={adminActionBusy || !selectedAdminFloorId}
                    className="w-full min-h-12 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded disabled:opacity-50"
                  >
                    Create Room
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};


import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { TextInput } from "../../../components/ui/TextInput";
import {
  createMaintenanceRequest,
  isSupportedAttachmentMimeType,
  RequestApiError,
  uploadMaintenanceRequestAttachments,
} from "../api/requestsApi";
import {
  listRequestBlocks,
  listRequestCampuses,
  listRequestCategories,
  listRequestFloors,
  listRequestRooms,
  type RequestBlockOption,
  type RequestCampusOption,
  type RequestCategoryOption,
  type RequestFloorOption,
  type RequestRoomOption,
} from "../api/referenceDataApi";
import type { MaintenanceRequest } from "../types";
import { useAuth } from "../../auth/AuthContext";
import { useLanguage, type TranslationKey } from "../../../lib/LanguageContext";

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type RequestField =
  | "title"
  | "description"
  | "categoryId"
  | "campusId"
  | "blockId"
  | "floorId"
  | "roomId"
  | "additionalLocationDetails";

type FieldErrors = Partial<Record<RequestField, string>>;

interface RequestImagePreview {
  file: File;
  previewUrl: string;
}

function getSubmissionErrorMessage(
  error: unknown,
  t: (key: TranslationKey) => string,
): string {
  if (error instanceof TypeError) {
    return t("submission.networkError");
  }
  if (
    (error instanceof RequestApiError && (error.status === 401 || error.status === 403)) ||
    (error instanceof Error && /session|sign in|unauthorized/i.test(error.message))
  ) {
    return t("submission.sessionExpired");
  }
  return error instanceof Error && error.message
    ? error.message
    : t("submission.submitError");
}

function validateFields(
  values: {
    title: string;
    description: string;
    categoryId: string;
    campusId: string;
    blockId: string;
    floorId: string;
    roomId: string;
    additionalLocationDetails: string;
  },
  categories: RequestCategoryOption[],
  campuses: RequestCampusOption[],
  blocks: RequestBlockOption[],
  floors: RequestFloorOption[],
  rooms: RequestRoomOption[],
  t: (key: TranslationKey) => string,
): FieldErrors {
  const errors: FieldErrors = {};
  const titleLength = values.title.trim().length;
  const descriptionLength = values.description.trim().length;
  if (titleLength < 5 || titleLength > 120) {
    errors.title = t("submission.titleError");
  }
  if (descriptionLength < 20 || descriptionLength > 2000) {
    errors.description = t("submission.descriptionError");
  }
  if (!categories.some((category) => category.id === values.categoryId && category.isActive)) {
    errors.categoryId = t("submission.categoryError");
  }
  if (!campuses.some((campus) => campus.id === values.campusId && campus.isActive)) {
    errors.campusId = t("submission.campusError");
  }
  if (
    !blocks.some(
      (block) => block.id === values.blockId && block.campusId === values.campusId && block.isActive,
    )
  ) {
    errors.blockId = t("submission.buildingError");
  }
  if (
    values.floorId &&
    !floors.some(
      (floor) => floor.id === values.floorId && floor.blockId === values.blockId && floor.isActive,
    )
  ) {
    errors.floorId = t("submission.floorError");
  }
  if (
    values.roomId &&
    (!values.floorId ||
      !rooms.some(
        (room) => room.id === values.roomId && room.floorId === values.floorId && room.isActive,
      ))
  ) {
    errors.roomId = t("submission.roomError");
  }
  if (values.additionalLocationDetails.trim().length > 500) {
    errors.additionalLocationDetails = t("submission.locationDetailsError");
  }
  return errors;
}

export function RequestSubmissionPage() {
  const { getAccessToken } = useAuth();
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [blockId, setBlockId] = useState("");
  const [floorId, setFloorId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [additionalLocationDetails, setAdditionalLocationDetails] = useState("");
  const [files, setFiles] = useState<RequestImagePreview[]>([]);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [fileError, setFileError] = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const [baseOptionsError, setBaseOptionsError] = useState("");
  const [blockError, setBlockError] = useState("");
  const [floorError, setFloorError] = useState("");
  const [roomError, setRoomError] = useState("");
  const [categories, setCategories] = useState<RequestCategoryOption[]>([]);
  const [campuses, setCampuses] = useState<RequestCampusOption[]>([]);
  const [blocks, setBlocks] = useState<RequestBlockOption[]>([]);
  const [floors, setFloors] = useState<RequestFloorOption[]>([]);
  const [rooms, setRooms] = useState<RequestRoomOption[]>([]);
  const [baseOptionsLoading, setBaseOptionsLoading] = useState(true);
  const [blocksLoading, setBlocksLoading] = useState(false);
  const [floorsLoading, setFloorsLoading] = useState(false);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [baseRetryKey, setBaseRetryKey] = useState(0);
  const [locationRetryKey, setLocationRetryKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdRequest, setCreatedRequest] = useState<MaintenanceRequest | null>(null);
  const [isComplete, setIsComplete] = useState(false);
  const submissionLock = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const objectUrls = useRef(new Map<File, string>());

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void getAccessToken()
      .then((accessToken) =>
        Promise.all([
          listRequestCategories(accessToken, controller.signal),
          listRequestCampuses(accessToken, controller.signal),
        ]),
      )
      .then(([nextCategories, nextCampuses]) => {
        if (active) {
          setCategories(nextCategories);
          setCampuses(nextCampuses);
          setBaseOptionsError("");
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setBaseOptionsError(getSubmissionErrorMessage(error, t));
        }
      })
      .finally(() => {
        if (active) setBaseOptionsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [getAccessToken, baseRetryKey, t]);

  useEffect(() => {
    if (!campusId) return;
    const controller = new AbortController();
    let active = true;
    void getAccessToken()
      .then((accessToken) => listRequestBlocks(accessToken, campusId, controller.signal))
      .then((result) => {
        if (active) {
          setBlocks(result.filter((block) => block.campusId === campusId));
          setBlockError("");
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setBlockError(getSubmissionErrorMessage(error, t));
        }
      })
      .finally(() => {
        if (active) setBlocksLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [campusId, locationRetryKey, getAccessToken, t]);

  useEffect(() => {
    if (!blockId) return;
    const controller = new AbortController();
    let active = true;
    void getAccessToken()
      .then((accessToken) => listRequestFloors(accessToken, blockId, controller.signal))
      .then((result) => {
        if (active) {
          setFloors(result.filter((floor) => floor.blockId === blockId));
          setFloorError("");
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setFloorError(getSubmissionErrorMessage(error, t));
        }
      })
      .finally(() => {
        if (active) setFloorsLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [blockId, locationRetryKey, getAccessToken, t]);

  useEffect(() => {
    if (!floorId) return;
    const controller = new AbortController();
    let active = true;
    void getAccessToken()
      .then((accessToken) => listRequestRooms(accessToken, floorId, controller.signal))
      .then((result) => {
        if (active) {
          setRooms(result.filter((room) => room.floorId === floorId));
          setRoomError("");
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setRoomError(getSubmissionErrorMessage(error, t));
        }
      })
      .finally(() => {
        if (active) setRoomsLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [floorId, locationRetryKey, getAccessToken, t]);

  useEffect(() => () => {
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.current.clear();
  }, []);

  function updateFieldError(field: RequestField) {
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function handleCampusChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextCampusId = event.target.value;
    setCampusId(nextCampusId);
    setBlockId("");
    setFloorId("");
    setRoomId("");
    setBlocks([]);
    setFloors([]);
    setRooms([]);
    setBlockError("");
    setFloorError("");
    setRoomError("");
    setBlocksLoading(Boolean(nextCampusId));
    setFloorsLoading(false);
    setRoomsLoading(false);
    updateFieldError("campusId");
    updateFieldError("blockId");
    updateFieldError("floorId");
    updateFieldError("roomId");
  }

  function handleBlockChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextBlockId = event.target.value;
    setBlockId(nextBlockId);
    setFloorId("");
    setRoomId("");
    setFloors([]);
    setRooms([]);
    setFloorError("");
    setRoomError("");
    setFloorsLoading(Boolean(nextBlockId));
    setRoomsLoading(false);
    updateFieldError("blockId");
    updateFieldError("floorId");
    updateFieldError("roomId");
  }

  function handleFloorChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextFloorId = event.target.value;
    setFloorId(nextFloorId);
    setRoomId("");
    setRooms([]);
    setRoomError("");
    setRoomsLoading(Boolean(nextFloorId));
    updateFieldError("floorId");
    updateFieldError("roomId");
  }

  function retryBaseOptions() {
    setBaseOptionsLoading(true);
    setBaseOptionsError("");
    setBaseRetryKey((current) => current + 1);
  }

  function retryLocationOptions() {
    setBlockError("");
    setFloorError("");
    setRoomError("");
    setBlocksLoading(Boolean(campusId));
    setFloorsLoading(Boolean(blockId));
    setRoomsLoading(Boolean(floorId));
    setLocationRetryKey((current) => current + 1);
  }

  function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    setFileError("");
    const available = Math.max(0, MAX_IMAGES - files.length);
    const accepted: File[] = [];
    let hasInvalidType = false;
    let hasOversizedFile = false;
    for (const file of selected) {
      if (!isSupportedAttachmentMimeType(file.type)) {
        hasInvalidType = true;
      } else if (file.size > MAX_IMAGE_BYTES) {
        hasOversizedFile = true;
      } else if (accepted.length < available) {
        accepted.push(file);
      }
    }
    const exceededLimit = selected.length > available;
    const acceptedPreviews = accepted.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      objectUrls.current.set(file, previewUrl);
      return { file, previewUrl };
    });
    setFiles((current) => [...current, ...acceptedPreviews]);
    if (exceededLimit) {
      setFileError(t("submission.imageLimitError"));
    } else if (hasInvalidType) {
      setFileError(t("submission.imageTypeError"));
    } else if (hasOversizedFile) {
      setFileError(t("submission.imageSizeError"));
    }
  }

  function removeFile(preview: RequestImagePreview) {
    const url = objectUrls.current.get(preview.file);
    if (url) URL.revokeObjectURL(url);
    objectUrls.current.delete(preview.file);
    setFiles((current) => current.filter((item) => item !== preview));
    setFileError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionLock.current || isSubmitting || isComplete) return;

    if (!createdRequest) {
      const errors = validateFields(
        { title, description, categoryId, campusId, blockId, floorId, roomId, additionalLocationDetails },
        categories,
        campuses,
        blocks,
        floors,
        rooms,
        t,
      );
      setFieldErrors(errors);
      if (Object.keys(errors).length > 0) {
        window.requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
        return;
      }
    }
    setSubmissionError("");

    submissionLock.current = true;
    setIsSubmitting(true);
    let request: MaintenanceRequest | null = createdRequest;
    try {
      if (!request) {
        const accessToken = await getAccessToken();
        if (!idempotencyKey.current) {
          idempotencyKey.current = crypto.randomUUID();
        }
        request = await createMaintenanceRequest(
          accessToken,
          {
            title: title.trim(),
            description: description.trim(),
            categoryId,
            campusId,
            blockId,
            floorId: floorId || null,
            roomId: roomId || null,
            additionalLocationDetails: additionalLocationDetails.trim() || null,
          },
          idempotencyKey.current,
        );
        idempotencyKey.current = null;
        setCreatedRequest(request);
      }
      if (!request) return;
      if (files.length > 0) {
        const attachmentToken = await getAccessToken();
        await uploadMaintenanceRequestAttachments(
          attachmentToken,
          request.id,
          files.map((item) => item.file),
        );
      }
      setIsComplete(true);
    } catch (error: unknown) {
      setSubmissionError(
        request
          ? t("submission.attachmentsFailed", { number: request.requestNumber }) + " " + getSubmissionErrorMessage(error, t)
          : getSubmissionErrorMessage(error, t),
      );
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  }

  if (isComplete && createdRequest) {
    return (
      <section className="request-submit-panel" aria-labelledby="request-submit-success-title">
        <p className="requests-heading__eyebrow">{t("submission.eyebrow")}</p>
        <div className="request-submit-success" role="status">
          <h1 id="request-submit-success-title">{t("submission.createdTitle")}</h1>
          <p>{t("submission.createdMessage", { number: createdRequest.requestNumber })}</p>
          <div className="request-submit-actions">
            <Link className="ui-button sign-in-button ui-button--medium" to={"/requests/" + createdRequest.id}>
              {t("submission.viewRequest")}
            </Link>
            <Link className="ui-button requests-secondary-button ui-button--medium" to="/requests">
              {t("submission.returnToList")}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isFormLocked = isSubmitting || createdRequest !== null;
  const locationError = blockError || floorError || roomError;

  return (
    <section className="request-submit-panel" aria-labelledby="request-submit-title">
      <header className="request-submit-heading">
        <div>
          <p className="requests-heading__eyebrow">{t("submission.eyebrow")}</p>
          <h1 id="request-submit-title">{t("submission.heading")}</h1>
          <p>{t("submission.intro")}</p>
        </div>
      </header>

      {baseOptionsError && (
        <div className="request-submit-error" role="alert">
          <p>{t("submission.optionsLoadError")}</p>
          <p>{baseOptionsError}</p>
          <Button variant="secondary" type="button" onClick={retryBaseOptions} loading={baseOptionsLoading}>
            {baseOptionsLoading ? t("submission.loadingOptions") : t("submission.retryOptions")}
          </Button>
        </div>
      )}
      {baseOptionsLoading && (
        <p className="request-submit-progress" role="status">{t("submission.loadingOptions")}</p>
      )}

      {createdRequest && submissionError && (
        <div className="request-submit-error" role="alert">
          <p>{submissionError}</p>
          <Link to={"/requests/" + createdRequest.id}>{t("submission.viewRequest")}</Link>
          {submissionError.includes(t("submission.sessionExpired")) && (
            <Link to="/login">{t("submission.signInAgain")}</Link>
          )}
        </div>
      )}
      {!createdRequest && submissionError && (
        <div className="request-submit-error" role="alert">
          <p>{submissionError}</p>
          {submissionError === t("submission.sessionExpired") && (
            <Link to="/login">{t("submission.signInAgain")}</Link>
          )}
        </div>
      )}

      <form className="request-submit-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <fieldset disabled={isFormLocked}>
          <legend>{t("submission.requestDetails")}</legend>
          <TextInput
            id="request-submit-title-field"
            label={t("submission.titleLabel")}
            value={title}
            minLength={5}
            maxLength={120}
            required
            error={fieldErrors.title}
            helperText={t("submission.titleHelp")}
            onChange={(event) => {
              setTitle(event.target.value);
              updateFieldError("title");
            }}
          />
          <div className="form-field request-submit-field--wide">
            <label htmlFor="request-submit-description">
              {t("submission.descriptionLabel")} <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="request-submit-description"
              value={description}
              minLength={20}
              maxLength={2000}
              required
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby="request-submit-description-help request-submit-description-error"
              onChange={(event) => {
                setDescription(event.target.value);
                updateFieldError("description");
              }}
            />
            <span className="field-helper" id="request-submit-description-help">{t("submission.descriptionHelp", { count: description.length })}</span>
            {fieldErrors.description && <span className="field-error" id="request-submit-description-error">{fieldErrors.description}</span>}
          </div>
          <div className="form-field">
            <label htmlFor="request-submit-category">
              {t("submission.categoryLabel")} <span aria-hidden="true">*</span>
            </label>
            <select
              id="request-submit-category"
              value={categoryId}
              required
              aria-invalid={Boolean(fieldErrors.categoryId)}
              aria-describedby={fieldErrors.categoryId ? "request-submit-category-error" : undefined}
              onChange={(event) => {
                setCategoryId(event.target.value);
                updateFieldError("categoryId");
              }}
            >
              <option value="">{t("submission.selectCategory")}</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            {fieldErrors.categoryId && <span className="field-error" id="request-submit-category-error">{fieldErrors.categoryId}</span>}
          </div>
        </fieldset>

        <fieldset disabled={isFormLocked}>
          <legend>{t("submission.location")}</legend>
          {(blocksLoading || floorsLoading || roomsLoading) && (
            <p className="request-submit-progress" role="status">{t("submission.loadingOptions")}</p>
          )}
          <div className="form-field">
            <label htmlFor="request-submit-campus">
              {t("submission.campusLabel")} <span aria-hidden="true">*</span>
            </label>
            <select
              id="request-submit-campus"
              value={campusId}
              required
              disabled={baseOptionsLoading || isFormLocked}
              aria-invalid={Boolean(fieldErrors.campusId)}
              aria-describedby={fieldErrors.campusId ? "request-submit-campus-error" : undefined}
              onChange={handleCampusChange}
            >
              <option value="">{t("submission.selectCampus")}</option>
              {campuses.map((campus) => <option key={campus.id} value={campus.id}>{campus.name}</option>)}
            </select>
            {fieldErrors.campusId && <span className="field-error" id="request-submit-campus-error">{fieldErrors.campusId}</span>}
          </div>
          <div className="form-field">
            <label htmlFor="request-submit-building">
              {t("submission.buildingLabel")} <span aria-hidden="true">*</span>
            </label>
            <select
              id="request-submit-building"
              value={blockId}
              required
              disabled={!campusId || blocksLoading || isFormLocked}
              aria-invalid={Boolean(fieldErrors.blockId)}
              aria-describedby={fieldErrors.blockId ? "request-submit-building-error" : undefined}
              onChange={handleBlockChange}
            >
              <option value="">{t("submission.selectBuilding")}</option>
              {blocks.map((block) => <option key={block.id} value={block.id}>{block.name}</option>)}
            </select>
            {fieldErrors.blockId && <span className="field-error" id="request-submit-building-error">{fieldErrors.blockId}</span>}
          </div>
          <div className="form-field">
            <label htmlFor="request-submit-floor">{t("submission.floorLabel")}</label>
            <select
              id="request-submit-floor"
              value={floorId}
              disabled={!blockId || floorsLoading || isFormLocked}
              aria-invalid={Boolean(fieldErrors.floorId)}
              aria-describedby={fieldErrors.floorId ? "request-submit-floor-error" : undefined}
              onChange={handleFloorChange}
            >
              <option value="">{t("submission.noFloor")}</option>
              {floors.map((floor) => <option key={floor.id} value={floor.id}>{floor.name}</option>)}
            </select>
            {fieldErrors.floorId && <span className="field-error" id="request-submit-floor-error">{fieldErrors.floorId}</span>}
          </div>
          <div className="form-field">
            <label htmlFor="request-submit-room">{t("submission.roomLabel")}</label>
            <select
              id="request-submit-room"
              value={roomId}
              disabled={!floorId || roomsLoading || isFormLocked}
              aria-invalid={Boolean(fieldErrors.roomId)}
              aria-describedby={fieldErrors.roomId ? "request-submit-room-error" : undefined}
              onChange={(event) => {
                setRoomId(event.target.value);
                updateFieldError("roomId");
              }}
            >
              <option value="">{t("submission.noRoom")}</option>
              {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
            </select>
            {fieldErrors.roomId && <span className="field-error" id="request-submit-room-error">{fieldErrors.roomId}</span>}
          </div>
          <div className="form-field request-submit-field--wide">
            <label htmlFor="request-submit-additional-location">{t("submission.additionalLocationLabel")}</label>
            <textarea
              id="request-submit-additional-location"
              value={additionalLocationDetails}
              maxLength={500}
              aria-invalid={Boolean(fieldErrors.additionalLocationDetails)}
              aria-describedby="request-submit-additional-location-help request-submit-additional-location-error"
              onChange={(event) => {
                setAdditionalLocationDetails(event.target.value);
                updateFieldError("additionalLocationDetails");
              }}
            />
            <span className="field-helper" id="request-submit-additional-location-help">{t("submission.additionalLocationHelp")}</span>
            {fieldErrors.additionalLocationDetails && <span className="field-error" id="request-submit-additional-location-error">{fieldErrors.additionalLocationDetails}</span>}
          </div>
          {locationError && (
            <div className="request-submit-inline-error" role="alert">
              <p>{locationError}</p>
              <Button variant="secondary" type="button" onClick={retryLocationOptions}>
                {t("submission.retryLocationOptions")}
              </Button>
            </div>
          )}
        </fieldset>

        <fieldset disabled={isFormLocked}>
          <legend>{t("submission.attachments")}</legend>
          <div className="form-field request-submit-field--wide">
            <label htmlFor="request-submit-images">{t("submission.imagesLabel")}</label>
            <input
              id="request-submit-images"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              disabled={files.length >= MAX_IMAGES || isFormLocked}
              aria-invalid={Boolean(fileError)}
              aria-describedby="request-submit-images-help request-submit-images-error"
              onChange={handleFilesChange}
            />
            <span className="field-helper" id="request-submit-images-help">{t("submission.imagesHelp", { count: files.length })}</span>
            {fileError && <span className="field-error" id="request-submit-images-error">{fileError}</span>}
          </div>
          {files.length > 0 && (
            <ul className="request-submit-image-list" aria-label={t("submission.selectedImages")}>
              {files.map((preview, index) => (
                <li className="request-submit-image" key={preview.file.name + preview.file.size + preview.file.lastModified + index}>
                  <img src={preview.previewUrl} alt="" />
                  <span title={preview.file.name}>{preview.file.name}</span>
                  {!isFormLocked && (
                    <Button
                      variant="outline"
                      size="small"
                      type="button"
                      aria-label={t("submission.removeImage", { name: preview.file.name })}
                      onClick={() => removeFile(preview)}
                    >
                      {t("submission.remove")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        {isSubmitting && <p className="request-submit-progress" role="status">{createdRequest ? t("submission.uploadingImages") : t("submission.submitting")}</p>}
        <div className="request-submit-actions">
          <Link className="ui-button ui-button--outline request-submit-cancel" to="/requests">
            {t("submission.cancel")}
          </Link>
          <Button
            type="submit"
            loading={isSubmitting}
            loadingLabel={createdRequest ? t("submission.uploadingImages") : t("submission.submitting")}
            disabled={baseOptionsLoading || blocksLoading || floorsLoading || roomsLoading || isSubmitting}
          >
            {isSubmitting
              ? (createdRequest ? t("submission.uploadingImages") : t("submission.submitting"))
              : (createdRequest ? t("submission.retryImageUpload") : t("submission.submit"))}
          </Button>
        </div>
      </form>
    </section>
  );
}

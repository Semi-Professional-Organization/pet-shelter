"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pet, PetStatus } from "@/types/pet";
import { petEditSchema, PetFormInput, isRehabilitationStatus } from "@/lib/validations/pet";
import { normalizePetStatus, getAllowedPetStatusTransitions } from "@/lib/domain/stateMachine";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { QrImageUpload } from "@/components/admin/QrImageUpload";
import { QrPreviewDialog } from "@/components/admin/QrPreviewDialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertCircle, Plus, X, Loader2, Star, Eye, Send } from "lucide-react";
import type { PhotoNotificationOptions } from "@/actions/pets";
import { CANONICAL_ROLES, PERMISSIONS, ROLE_LABELS, roleHasPermission } from "@/lib/security/permissions";
import { localDayString } from "@/lib/domain/calendarDay";
import { isIsoDate } from "@/lib/domain/transparency";
import {
  AGE_BANDS,
  computeAgeCategory,
  formatAgeBandRange,
  formatAgeString,
} from "@/lib/domain/petAge";

/** Admin UI is English-only; the year range beside each name comes from the domain (PS-114). */
const ADMIN_AGE_BAND_NAMES: Record<(typeof AGE_BANDS)[number], string> = {
  puppy_kitten: "Puppy / Kitten",
  young: "Young",
  adult: "Adult",
  senior: "Senior",
};

// Who can save a pet and email its sponsors, read from the permission matrix rather than named
// here, so the note follows the matrix the action enforces. "Super Admin" today.
const SPONSOR_EMAIL_ROLES = new Intl.ListFormat("en", { type: "disjunction" }).format(
  CANONICAL_ROLES.filter(
    (role) =>
      roleHasPermission(role, PERMISSIONS.MANAGE_PETS) &&
      roleHasPermission(role, PERMISSIONS.SEND_SHELTER_EMAIL)
  ).map((role) => ROLE_LABELS[role])
);

interface PetFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingPet?: Pet | null;
  /**
   * Takes the form once per opening. The dialog waits for it (an async handler's promise) and
   * then asks to close, keeping Save locked until it opens again, so a parent that keeps it open
   * after a save must close and reopen it, with the closed dialog rendered in between. A handler
   * that throws or rejects is taken to have saved nothing: Save unlocks for another try and the
   * dialog stays open. So a handler that may already have saved must resolve, and report its
   * failure itself, or a retry saves twice.
   * (`tasks/decisions/2026-10-20-the-pet-form-locks-save-until-it-opens-again.md`)
   */
  onSave: (data: PetFormInput, notification?: PhotoNotificationOptions) => void | Promise<void>;
  /**
   * SEND_SHELTER_EMAIL. Without it the server emails nobody, so the form does not offer to (#274).
   */
  canEmailSponsors: boolean;
}

export function PetFormDialog({
  open,
  onOpenChange,
  editingPet,
  onSave,
  canEmailSponsors,
}: PetFormDialogProps) {
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>(["Vaccinated", "House-Trained"]);
  const [primaryImage, setPrimaryImage] = useState<string | null>(null);
  const [galleryImages, setGalleryImages] = useState<Array<{ url: string; name: string; size: number }>>([]);
  const [qrPreviewOpen, setQrPreviewOpen] = useState(false);
  const [notifySponsors, setNotifySponsors] = useState(true);
  const [caregiverCaption, setCaregiverCaption] = useState("");

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PetFormInput>({
    // `petEditSchema`, which fills no defaults: a key `reset()` below does not load arrives absent,
    // and the server keeps its stored value, instead of arriving as a default and overwriting it
    // (#306). A new record's defaults are applied by `createPet`, which parses with `petFormSchema`.
    resolver: zodResolver(petEditSchema),
    defaultValues: {
      name: "",
      species: "dog",
      breed: "",
      birthDate: "",
      birthDateIsEstimate: true,
      gender: "Male",
      size: "Medium",
      weight: "15 kg",
      status: "Available",
      adoptionFee: "Free",
      description: "",
      rescueStory: "",
      image: "https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=800&q=80",
      tags: ["Vaccinated", "House-Trained"],
      featured: false,
      intakeDate: localDayString(),
      customQrUrl: "",
      vaccinated: true,
      microchipped: true,
      spayedNeutered: true,
      specialNeeds: "",
      goodWithDogs: true,
      goodWithCats: true,
      goodWithKids: true,
      energyLevel: "Moderate",
    },
  });

  const [prevKey, setPrevKey] = useState<string | null>(null);
  const currentKey = open ? (editingPet ? `edit-${editingPet.id}` : "create-new") : null;

  // Set by the first submit and cleared only when the dialog opens again. The
  // dialog stays mounted while it animates closed, and a click in that window
  // must not hand the same form to `onSave` twice: that is two pet records.
  // (A fast double-click is already stopped by `isSubmitting`, which
  // react-hook-form sets on the first click.) The ref is the guard, read
  // synchronously, so two submits dispatched before a re-render cannot both
  // pass; the state is what locks the button.
  const submittedRef = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  // Shown when `onSave` fails before taking the form, so a retry is a decision, not a guess.
  const [saveFailed, setSaveFailed] = useState(false);
  // Which opening this is, so a save that settles after the dialog was closed and
  // opened again cannot close or unlock the new opening.
  const openingRef = useRef(0);
  useLayoutEffect(() => {
    // Here rather than beside `setSubmitted(false)` below, since a ref must not
    // be written during render; and a layout effect, so the ref is cleared in the
    // same commit as the button, before the reopened dialog can be used.
    if (currentKey !== null) {
      submittedRef.current = false;
      openingRef.current += 1;
    }
  }, [currentKey]);

  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (currentKey !== null) {
      setSubmitted(false);
      setSaveFailed(false);
    }
    // Reset alongside every other per-pet field. Without this, a caregiver note
    // typed for one animal survives closing the dialog and would be emailed to a
    // different animal's supporters.
    setNotifySponsors(true);
    setCaregiverCaption("");
    if (editingPet) {
      reset({
        name: editingPet.name,
        species: editingPet.species,
        breed: editingPet.breed,
        // `birthDate` is always present on a mapped pet — `mapDbPetToPet` derives one for legacy
        // rows — so the field opens with the stored value rather than blank.
        birthDate: editingPet.birthDate ?? "",
        birthDateIsEstimate: editingPet.birthDateIsEstimate ?? true,
        gender: editingPet.gender,
        size: editingPet.size,
        weight: editingPet.weight,
        // Normalized: the legacy `Rehabilitation` alias matches no <option> below, so a
        // controlled select would fall back to the first one — silently rewriting an animal
        // under care to Available on the next save.
        status: normalizePetStatus(editingPet.status),
        adoptionFee: editingPet.adoptionFee,
        description: editingPet.description,
        rescueStory: editingPet.rescueStory,
        image: editingPet.image,
        tags: editingPet.tags,
        featured: editingPet.featured || false,
        intakeDate: editingPet.intakeDate,
        customQrUrl: editingPet.customQrUrl || "",
        // Loaded only while the animal is under care. A row that left rehabilitation before its
        // status change cleared them (#208) still holds them, and the schema refuses them off that
        // status: loaded, they failed validation inside the hidden rehabilitation block and Save
        // appeared to do nothing. Left out, the save clears them.
        ...(isRehabilitationStatus(editingPet.status)
          ? {
              rehabStage: editingPet.rehabStage,
              rehabStageMs: editingPet.rehabStageMs,
              rehabProgressPercent: editingPet.rehabProgressPercent,
            }
          : {}),
        // No `isArchived` or `deletedAt`: this dialog has no control for them, and a stale row's
        // copy un-archived an animal archived since it loaded (#306). The archive action owns them.
        vaccinated: editingPet.medical.vaccinated,
        microchipped: editingPet.medical.microchipped,
        spayedNeutered: editingPet.medical.spayedNeutered,
        specialNeeds: editingPet.medical.specialNeeds || "",
        goodWithDogs: editingPet.compatibility.goodWithDogs,
        goodWithCats: editingPet.compatibility.goodWithCats,
        goodWithKids: editingPet.compatibility.goodWithKids,
        energyLevel: editingPet.compatibility.energyLevel as "Low" | "Moderate" | "High",
      });
      setTags(editingPet.tags);
      setPrimaryImage(editingPet.image);
      setGalleryImages(
        (editingPet.galleryImages || []).map((url) => ({
          url,
          name: url.split("/").pop() || url,
          size: 0,
        }))
      );
    } else {
      const defaultImg = "https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=800&q=80";
      reset({
        name: "",
        species: "dog",
        breed: "",
        birthDate: "",
        birthDateIsEstimate: true,
        gender: "Male",
        size: "Medium",
        weight: "15 kg",
        status: "Available",
        adoptionFee: "Free",
        description: "",
        rescueStory: "",
        image: defaultImg,
        tags: ["Vaccinated", "Friendly"],
        featured: false,
        intakeDate: localDayString(),
        customQrUrl: "",
        rehabStage: undefined,
        rehabStageMs: undefined,
        rehabProgressPercent: undefined,
        vaccinated: true,
        microchipped: true,
        spayedNeutered: true,
        specialNeeds: "",
        goodWithDogs: true,
        goodWithCats: true,
        goodWithKids: true,
        energyLevel: "Moderate",
      });
      setTags(["Vaccinated", "Friendly"]);
      setPrimaryImage(defaultImg);
      setGalleryImages([]);
    }
  }

  const handleAddTag = () => {
    if (tagInput.trim() && !tags.includes(tagInput.trim())) {
      const newTags = [...tags, tagInput.trim()];
      setTags(newTags);
      setValue("tags", newTags, { shouldValidate: true });
      setTagInput("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const newTags = tags.filter((t) => t !== tagToRemove);
    setTags(newTags);
    setValue("tags", newTags, { shouldValidate: true });
  };

  // Rehabilitation details are only collected — and only valid — while the pet is under care.
  const statusField = register("status");
  const watchedStatus = watch("status");
  const isUnderRehabilitation = isRehabilitationStatus(watchedStatus);

  const watchedBirthDate = watch("birthDate");
  const watchedIntakeDate = watch("intakeDate");

  /**
   * The age and band the site will show for this animal, recomputed as the operator types.
   *
   * Shown rather than stored. `mapDbPetToPet` derives both from `birthDate` on every read, so
   * anything stored here would only ever be a second opinion that goes stale — which is exactly
   * how a typed "2 years" used to drift a year per year away from the displayed age.
   */
  /**
   * Upper bound for the date picker: the intake date, except when the animal already carries a
   * later one.
   *
   * Without that exception a row whose stored birthday is out of range — the shape that
   * `@default("2024-01-01")` produces for anything that arrived before 2024 — is refused by the
   * browser on `rangeOverflow` before the resolver ever runs, and a `rangeOverflow` never reaches
   * `errors.birthDate`. The operator gets a native bubble and no in-page explanation.
   *
   * This does not make such a record savable as-is, and an earlier version of this comment
   * claimed it did. `petFormSchema` still rejects `birthDate > intakeDate`, so the save is still
   * blocked — but now by the schema, with the reason rendered under the field, and with the
   * picker willing to show the offending date so it can be corrected in the same form. The gain
   * is a legible refusal and a path to fix it, not permission to keep it.
   */
  const birthDateMax = useMemo(() => {
    if (!watchedIntakeDate) return undefined;
    const stored = editingPet?.birthDate;
    return stored && stored > watchedIntakeDate ? stored : watchedIntakeDate;
  }, [watchedIntakeDate, editingPet?.birthDate]);

  // A later stored day stays in range, so the schema can explain the refusal under the field.
  const today = localDayString();
  const storedIntakeDate = editingPet?.intakeDate;
  const intakeDateMax = storedIntakeDate && isIsoDate(storedIntakeDate) && storedIntakeDate > today
    ? storedIntakeDate
    : today;

  const derivedAge = useMemo(() => {
    if (!watchedBirthDate || !/^\d{4}-\d{2}-\d{2}$/.test(watchedBirthDate)) return null;
    return {
      age: formatAgeString(watchedBirthDate).en,
      band: computeAgeCategory(watchedBirthDate),
    };
  }, [watchedBirthDate]);

  const allowedStatusOptions = useMemo(() => {
    if (editingPet?.status) {
      return getAllowedPetStatusTransitions(editingPet.status);
    }
    return ["Available", "Pending", "Adopted", "In Rehabilitation"] as PetStatus[];
  }, [editingPet?.status]);

  const handleStatusChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    statusField.onChange(event);
    const next = event.target.value as Pet["status"];
    if (!isRehabilitationStatus(next)) {
      setValue("rehabStage", undefined, { shouldValidate: true });
      setValue("rehabStageMs", undefined, { shouldValidate: true });
      setValue("rehabProgressPercent", undefined, { shouldValidate: true });
    }
  };

  // Photos present in the form that are not already on the saved record. This is
  // what decides whether supporters hear about this save at all — editing a
  // description or reordering an existing gallery notifies nobody.
  const existingGallery = editingPet?.galleryImages || [];
  const newlyAddedPhotos = galleryImages
    .map((img) => img.url)
    .filter((url) => url && !existingGallery.includes(url));
  const hasNewsForSponsors = Boolean(editingPet) && newlyAddedPhotos.length > 0;
  // The dispatcher emails nobody about an archived animal, whoever saves.
  const isArchived = Boolean(editingPet?.isArchived);
  const canNotifySponsors = hasNewsForSponsors && canEmailSponsors && !isArchived;

  const onSubmit = async (data: PetFormInput) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitted(true);
    setSaveFailed(false);
    const opening = openingRef.current;
    // Update with current image selections
    const finalData = {
      ...data,
      image: primaryImage || data.image,
      galleryImages: galleryImages.map((img) => img.url),
    };
    try {
      // Awaited, so a handler that fails before taking the form is caught whether it throws or,
      // being async, rejects. The table's handler applies the change locally and syncs with the
      // server in the background, so this settles at once and the dialog closes as before.
      await onSave(
        finalData as PetFormInput,
        canNotifySponsors
          ? { notifySponsors, caption: caregiverCaption.trim() || undefined }
          : undefined
      );
    } catch (error) {
      // Reported rather than left unhandled. If this is still the opening that saved, the
      // dialog stays open: unlock it so the operator can try again.
      console.error("[PetFormDialog] onSave failed before taking the form:", error);
      if (openingRef.current === opening) {
        submittedRef.current = false;
        setSubmitted(false);
        setSaveFailed(true);
      }
      return;
    }
    // A save that settles after the dialog was closed and opened again belongs to the earlier
    // opening: closing now would throw the new one away.
    if (openingRef.current !== opening) return;
    // The form closes itself, so the lock set above lasts only while it animates out.
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 bg-card border-border">
        <DialogHeader className="mb-4 pb-2 border-b border-border">
          <DialogTitle className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {editingPet ? `Edit Pet Profile: ${editingPet.name}` : "Add New Rescue Animal"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground mt-1">
            Update pet particulars, medical clearance, and rescue background details.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          
          {/* 1. Basic Info */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-foreground border-b border-border pb-1">
              1. Basic Particulars
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-sm font-semibold">Pet Name *</Label>
                <Input id="name" placeholder="e.g. Barnaby" className="text-sm py-2.5" {...register("name")} />
                {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="species" className="text-sm font-semibold">Species *</Label>
                <select
                  id="species"
                  {...register("species")}
                  className="w-full bg-background border border-input px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-foreground"
                >
                  <option value="dog">Dog</option>
                  <option value="cat">Cat</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="breed" className="text-sm font-semibold">Breed *</Label>
                <Input id="breed" placeholder="e.g. Mixed Breed / Tabby" className="text-sm py-2.5" {...register("breed")} />
                {errors.breed && <p className="text-xs text-destructive">{errors.breed.message}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="gender" className="text-sm font-semibold">Gender *</Label>
                <select
                  id="gender"
                  {...register("gender")}
                  className="w-full bg-background border border-input px-3 py-2 text-sm text-foreground"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="birthDate" className="text-sm font-semibold">Birth Date *</Label>
                <Input
                  id="birthDate"
                  type="date"
                  max={birthDateMax}
                  className="text-sm py-2"
                  {...register("birthDate")}
                />
                {errors.birthDate && (
                  <p className="text-xs text-destructive">{errors.birthDate.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="intakeDate" className="text-sm font-semibold">Intake Date *</Label>
                <Input
                  id="intakeDate"
                  type="date"
                  max={intakeDateMax}
                  aria-describedby="intakeDateHelp"
                  className="text-sm py-2"
                  {...register("intakeDate")}
                />
                <p id="intakeDateHelp" className="text-xs text-muted-foreground">
                  The day the animal came into care. If it was born at the shelter, use its birth date.
                </p>
                {errors.intakeDate && (
                  <p className="text-xs text-destructive">{errors.intakeDate.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label id="ageStageLabel" className="text-sm font-semibold">Age Stage</Label>
                {/* Read-only on purpose. Both values are computed from the birth date by the
                    domain, and the whole point of PS-114 was that a separately stored band and a
                    separately typed age string went stale while the animal kept ageing.
                    Not a form control, so the label above cannot use htmlFor; aria-labelledby is
                    what stops a screen reader announcing the value with no name. */}
                <div
                  aria-labelledby="ageStageLabel"
                  role="status"
                  className="w-full border border-input bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
                >
                  {derivedAge
                    ? `${derivedAge.age} — ${ADMIN_AGE_BAND_NAMES[derivedAge.band]} (${formatAgeBandRange(derivedAge.band)})`
                    : "Enter a birth date"}
                </div>
                <div className="flex items-center gap-2.5 pt-0.5">
                  <input
                    type="checkbox"
                    id="birthDateIsEstimate"
                    {...register("birthDateIsEstimate")}
                    className="size-4.5 accent-foreground"
                  />
                  <Label htmlFor="birthDateIsEstimate" className="text-xs font-medium cursor-pointer">
                    Estimated — exact date unknown
                  </Label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="size" className="text-sm font-semibold">Size *</Label>
                <select
                  id="size"
                  {...register("size")}
                  className="w-full bg-background border border-input px-3 py-2 text-sm text-foreground"
                >
                  <option value="Small">Small (&lt; 10 kg)</option>
                  <option value="Medium">Medium (10–25 kg)</option>
                  <option value="Large">Large (25+ kg)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="weight" className="text-sm font-semibold">Weight *</Label>
                <Input id="weight" placeholder="e.g. 18 kg" className="text-sm py-2 font-mono" {...register("weight")} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="status" className="text-sm font-semibold">Adoption Status *</Label>
                <select
                  id="status"
                  {...statusField}
                  onChange={handleStatusChange}
                  className="w-full bg-background border border-input px-3 py-2 text-sm text-foreground font-semibold"
                >
                  {allowedStatusOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === "Pending"
                        ? "Pending Application"
                        : opt === "Adopted"
                        ? "Adopted (Happy Tail)"
                        : opt === "In Rehabilitation"
                        ? "In Rehabilitation (Under Care)"
                        : opt === "Available"
                        ? "Available"
                        : // An unrecognised stored status, offered first so the row can be
                          // corrected; named as stored so staff can see what to fix.
                          `Unrecognised: ${opt}`}
                    </option>
                  ))}
                </select>
                {errors.status && (
                  <p className="text-xs text-destructive">
                    Choose a recognised status before saving.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adoptionFee" className="text-sm font-semibold">Adoption Fee *</Label>
                <Input id="adoptionFee" placeholder="e.g. Free" className="text-sm py-2 font-mono" {...register("adoptionFee")} />
              </div>
            </div>

            {isUnderRehabilitation && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border border-dashed border-border p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="rehabStage" className="text-sm font-semibold">Rehabilitation Stage</Label>
                  <Input
                    id="rehabStage"
                    placeholder="e.g. Post-operative physiotherapy"
                    className="text-sm py-2"
                    {...register("rehabStage")}
                  />
                  {errors.rehabStage && (
                    <p className="text-xs text-destructive">{errors.rehabStage.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rehabStageMs" className="text-sm font-semibold">Peringkat Pemulihan (BM)</Label>
                  <Input
                    id="rehabStageMs"
                    placeholder="cth. Fisioterapi selepas pembedahan"
                    className="text-sm py-2"
                    {...register("rehabStageMs")}
                  />
                  {errors.rehabStageMs && (
                    <p className="text-xs text-destructive">{errors.rehabStageMs.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rehabProgressPercent" className="text-sm font-semibold">Progress (%)</Label>
                  <Input
                    id="rehabProgressPercent"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    placeholder="0-100"
                    className="text-sm py-2 font-mono"
                    {...register("rehabProgressPercent", {
                      setValueAs: (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
                    })}
                  />
                  {errors.rehabProgressPercent && (
                    <p className="text-xs text-destructive">{errors.rehabProgressPercent.message}</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. Photo & Visuals */}
          <div className="space-y-6 border-t border-border pt-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-foreground border-b border-border pb-1">
              2. Photo & Visuals
            </h3>

            {/* Primary Image Upload */}
            <div className="space-y-3">
              <div>
                <Label className="text-sm font-semibold mb-3 block">Primary Photo for Listing *</Label>
                <ImageUpload
                  maxImages={1}
                  onImagesChange={(images) => {
                    if (images.length > 0) {
                      setPrimaryImage(images[0].url);
                      setValue("image", images[0].url, { shouldValidate: true });
                    } else {
                      setPrimaryImage(null);
                      setValue("image", "", { shouldValidate: true });
                    }
                  }}
                  initialImages={
                    primaryImage
                      ? [
                          {
                            url: primaryImage,
                            name: primaryImage.split("/").pop() || primaryImage,
                            size: 0,
                          },
                        ]
                      : []
                  }
                  label=""
                  description="Upload or drag-and-drop the main pet photo"
                />
              </div>
            </div>

            {/* Gallery Images Upload */}
            <div className="space-y-3 pt-2">
              <div>
                <Label className="text-sm font-semibold mb-3 block">Gallery Photos (up to 3 additional)</Label>
                <ImageUpload
                  maxImages={3}
                  onImagesChange={setGalleryImages}
                  initialImages={galleryImages}
                  label=""
                  description="Add 3 more photos to showcase the pet from different angles"
                />
                {/* Always mounted, so a screen reader announces the text when a photo is added. */}
                <p role="status" className="text-xs text-muted-foreground leading-relaxed not-empty:mt-3">
                  {hasNewsForSponsors &&
                    !canNotifySponsors &&
                    (isArchived
                      ? "Sponsors will not be emailed about photos added while this animal is archived."
                      : `Sponsors will not be emailed about photos you add. That needs the ${SPONSOR_EMAIL_ROLES} role, and only the save that adds a photo can send it.`)}
                </p>
              </div>

              {canNotifySponsors && (
                <div className="border border-border bg-muted/40 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <input
                      id="notify-sponsors"
                      type="checkbox"
                      checked={notifySponsors}
                      onChange={(e) => setNotifySponsors(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-primary cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <label
                        htmlFor="notify-sponsors"
                        className="flex items-center gap-1.5 text-sm font-semibold text-foreground cursor-pointer"
                      >
                        <Send className="size-3.5" aria-hidden="true" />
                        Notify active sponsors about this photo update
                      </label>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        {newlyAddedPhotos.length} new photo
                        {newlyAddedPhotos.length === 1 ? "" : "s"} detected. Emails go only to
                        this animal&apos;s reconciled sponsors on a qualifying tier who have
                        not opted out of photo updates.
                      </p>
                    </div>
                  </div>

                  {notifySponsors && (
                    <div className="space-y-1.5 pl-7">
                      <Label htmlFor="caregiver-caption" className="text-xs font-semibold">
                        Caregiver note (optional)
                      </Label>
                      <Textarea
                        id="caregiver-caption"
                        value={caregiverCaption}
                        onChange={(e) => setCaregiverCaption(e.target.value)}
                        maxLength={280}
                        rows={2}
                        placeholder="e.g. Barnaby finally mastered the stairs this morning!"
                        className="text-sm"
                      />
                      <p className="text-xs text-muted-foreground">
                        {caregiverCaption.length}/280 characters. Included in the email.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Dedicated Donation QR (optional) */}
            <div className="space-y-3 pt-2 border-t border-border">
              <QrImageUpload
                label="Dedicated Donation QR (optional)"
                description="For a medical fund drive scoped to this animal. Leave empty to use the shelter-wide codes."
                value={watch("customQrUrl") ?? ""}
                onChange={(url) =>
                  setValue("customQrUrl", url, { shouldValidate: true, shouldDirty: true })
                }
              />
              {errors.customQrUrl && (
                <p className="text-3xs text-destructive font-medium">
                  {errors.customQrUrl.message}
                </p>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setQrPreviewOpen(true)}
                className="text-xs"
              >
                <Eye className="size-3.5 mr-1.5" /> Preview donor view
              </Button>
            </div>
          </div>

          {/* 3. Description & Rescue Story */}
          <div className="space-y-4 border-t border-border pt-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-foreground border-b border-border pb-1">
              3. Description & Rescue Story
            </h3>

            <div className="space-y-1.5">
              <Label htmlFor="description" className="text-sm font-semibold">Short Card Summary *</Label>
              <Input
                id="description"
                placeholder="e.g. Gentle adult dog with calm temperament, walks nicely on leash."
                className="text-sm py-2"
                {...register("description")}
              />
              {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rescueStory" className="text-sm font-semibold">Full Rescue Background Story *</Label>
              <Textarea
                id="rescueStory"
                rows={3}
                placeholder="Tell the animal's rescue story in Petaling Jaya, rehabilitation progress, and personality traits..."
                className="text-sm leading-relaxed"
                {...register("rescueStory")}
              />
              {errors.rescueStory && <p className="text-xs text-destructive">{errors.rescueStory.message}</p>}
            </div>

            {/* Dynamic Tags */}
            <div className="space-y-2 pt-1">
              <Label className="text-sm font-semibold">Characteristic Tags & Badges *</Label>
              <div className="flex gap-2">
                <Input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="Type trait (e.g. 'House-Trained', 'Playful') and press Add..."
                  className="text-sm py-2"
                />
                <Button type="button" variant="outline" size="sm" onClick={handleAddTag} className="text-xs font-semibold px-4">
                  <Plus className="size-3.5 mr-1" /> Add Tag
                </Button>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 bg-secondary text-secondary-foreground border border-border px-3 py-1 text-xs font-semibold"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label={`Remove tag ${tag}`}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 4. Veterinary & Compatibility */}
          <div className="space-y-4 border-t border-border pt-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-foreground border-b border-border pb-1">
              4. Veterinary Clearance & Compatibility
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex items-center gap-2.5">
                <input type="checkbox" id="vaccinated" {...register("vaccinated")} className="size-4.5 accent-foreground" />
                <Label htmlFor="vaccinated" className="text-sm font-medium cursor-pointer">Vaccinated</Label>
              </div>

              <div className="flex items-center gap-2.5">
                <input type="checkbox" id="microchipped" {...register("microchipped")} className="size-4.5 accent-foreground" />
                <Label htmlFor="microchipped" className="text-sm font-medium cursor-pointer">Microchipped</Label>
              </div>

              <div className="flex items-center gap-2.5">
                <input type="checkbox" id="spayedNeutered" {...register("spayedNeutered")} className="size-4.5 accent-foreground" />
                <Label htmlFor="spayedNeutered" className="text-sm font-medium cursor-pointer">Spayed / Neutered</Label>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="specialNeeds" className="text-sm font-semibold">Special Medical Notes (Optional)</Label>
              <Input id="specialNeeds" placeholder="e.g. Daily allergy supplement; healthy recovery from knee surgery" className="text-sm py-2" {...register("specialNeeds")} />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
              <div className="flex items-center gap-2.5">
                <input type="checkbox" id="goodWithDogs" {...register("goodWithDogs")} className="size-4.5 accent-foreground" />
                <Label htmlFor="goodWithDogs" className="text-sm font-medium cursor-pointer">Good with Dogs</Label>
              </div>

              <div className="flex items-center gap-2.5">
                <input type="checkbox" id="goodWithCats" {...register("goodWithCats")} className="size-4.5 accent-foreground" />
                <Label htmlFor="goodWithCats" className="text-sm font-medium cursor-pointer">Good with Cats</Label>
              </div>

              <div className="flex items-center gap-2.5">
                <input type="checkbox" id="goodWithKids" {...register("goodWithKids")} className="size-4.5 accent-foreground" />
                <Label htmlFor="goodWithKids" className="text-sm font-medium cursor-pointer">Good with Kids</Label>
              </div>

              <div className="space-y-1">
                <Label htmlFor="energyLevel" className="text-xs font-semibold">Energy Level</Label>
                <select id="energyLevel" {...register("energyLevel")} className="w-full bg-background border border-input px-2 py-1.5 text-xs text-foreground">
                  <option value="Low">Low</option>
                  <option value="Moderate">Moderate</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2 border-t border-border/60">
              <input type="checkbox" id="featured" {...register("featured")} className="size-4.5 accent-foreground" />
              <Label htmlFor="featured" className="text-sm font-semibold cursor-pointer flex items-center gap-1.5">
                <Star className="size-4 text-warning-accent fill-warning-accent/20" />
                Feature on Homepage Showcase
              </Label>
            </div>
          </div>

          {saveFailed && (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-destructive/40 bg-destructive/10 px-4 py-3 rounded-xl text-sm text-destructive"
            >
              <AlertCircle className="size-4 mt-0.5 shrink-0" />
              <span>The pet record was not saved. Check the form and try again.</span>
            </div>
          )}

          {/* Submit */}
          <div className="border-t border-border pt-5 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="text-sm font-semibold px-5">
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || submitted} className="text-sm font-semibold px-7">
              {isSubmitting || submitted ? (
                <>
                  <Loader2 className="size-4 animate-spin mr-1.5" />
                  Saving...
                </>
              ) : editingPet ? (
                "Update Pet Profile"
              ) : (
                "Create Pet Record"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>

      {/* Mounted only while open: otherwise it resolves (and can encode) a QR
          on every keystroke of the pet form. */}
      {qrPreviewOpen && (
        <QrPreviewDialog
          open={qrPreviewOpen}
          onOpenChange={setQrPreviewOpen}
          petCustomQrUrl={watch("customQrUrl") ?? ""}
          petName={watch("name") || editingPet?.name || "This animal"}
        />
      )}
    </Dialog>
  );
}

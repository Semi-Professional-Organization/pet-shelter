"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { submitVolunteerApplicationAction } from "@/actions/volunteers";
import { Field, FIELD_ROW_CLASS } from "@/components/features/adoptions/AdoptionFormFields";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  volunteerApplicationSchema,
  type VolunteerHelpType,
  type Weekday,
} from "@/lib/validations/volunteer";

type Bilingual = { en: string; ms: string };

const HELP_LABELS: Record<VolunteerHelpType, Bilingual> = {
  shifts: { en: "Regular sessions", ms: "Sesi berkala" },
  projects: {
    en: "Occasional project days, on your own or with a group",
    ms: "Hari projek sekali-sekala, sendiri atau bersama kumpulan",
  },
};

const DAY_LABELS: Record<Weekday, Bilingual> = {
  mon: { en: "Monday", ms: "Isnin" },
  tue: { en: "Tuesday", ms: "Selasa" },
  wed: { en: "Wednesday", ms: "Rabu" },
  thu: { en: "Thursday", ms: "Khamis" },
  fri: { en: "Friday", ms: "Jumaat" },
  sat: { en: "Saturday", ms: "Sabtu" },
  sun: { en: "Sunday", ms: "Ahad" },
};

/** One sentence for each field, whatever is wrong with it. The schema's own messages are English. */
const MISTAKES = {
  name: {
    en: "Please enter your full name, up to 100 characters.",
    ms: "Sila masukkan nama penuh anda, tidak melebihi 100 aksara.",
  },
  phone: {
    en: "Please enter one phone number, such as 012-345 6789.",
    ms: "Sila masukkan satu nombor telefon, contohnya 012-345 6789.",
  },
  email: {
    en: "Please enter an email address, such as name@example.com.",
    ms: "Sila masukkan alamat e-mel, contohnya nama@example.com.",
  },
  helpTypes: {
    en: "Please choose at least one way to help.",
    ms: "Sila pilih sekurang-kurangnya satu cara untuk membantu.",
  },
  availableDays: {
    en: "Please choose at least one day.",
    ms: "Sila pilih sekurang-kurangnya satu hari.",
  },
  notes: {
    en: "Please keep your note to 500 characters or fewer.",
    ms: "Sila hadkan nota anda kepada 500 aksara.",
  },
  consent: {
    en: "Please tick this box so that we may keep your details and contact you.",
    ms: "Sila tandakan kotak ini supaya kami boleh menyimpan butiran anda dan menghubungi anda.",
  },
} satisfies Record<string, Bilingual>;

/** A ref that moves focus to a message as it appears, so that a screen reader reads it. */
const focusOnArrival = (element: HTMLElement | null) => element?.focus();

function CheckboxRow({ children, ...input }: ComponentProps<"input"> & { children: ReactNode }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-start gap-3 py-2 text-sm leading-relaxed text-foreground">
      <input type="checkbox" className="mt-0.5 size-4.5 shrink-0 accent-foreground" {...input} />
      <span>{children}</span>
    </label>
  );
}

function CheckboxGroup({
  id,
  legend,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  legend: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset aria-describedby={cn(hint && `${id}-hint`, error && `${id}-error`) || undefined}>
      <legend className="text-sm font-semibold text-foreground">{legend}</legend>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      )}
      <div className={className}>{children}</div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * The public volunteer application form (#264).
 *
 * Checked in the browser with the schema the server uses, and stored by
 * {@link submitVolunteerApplicationAction}. The server answers in English, so a refusal shows this
 * form's own sentence instead.
 */
export function VolunteerForm() {
  const { t, isMs } = useLanguage();
  const say = ({ en, ms }: Bilingual) => (isMs ? ms : en);
  const [outcome, setOutcome] = useState<"sent" | "unconfirmed" | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isReady, isSubmitting },
  } = useForm({
    resolver: zodResolver(volunteerApplicationSchema),
    defaultValues: { name: "", phone: "", email: "", helpTypes: [], availableDays: [], notes: "" },
  });

  const mistake = (field: keyof typeof MISTAKES) => (errors[field] ? say(MISTAKES[field]) : undefined);
  /** The registration of a text control, with the ids `Field` gives its hint and error. */
  const control = (field: "name" | "phone" | "email" | "notes", hasHint = false) => ({
    id: `volunteer-${field}`,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby":
      cn(hasHint && `volunteer-${field}-hint`, errors[field] && `volunteer-${field}-error`) || undefined,
    ...register(field),
  });

  const send = handleSubmit(async (application) => {
    setOutcome(null);
    try {
      const { success } = await submitVolunteerApplicationAction(application);
      setOutcome(success ? "sent" : "unconfirmed");
    } catch {
      setOutcome("unconfirmed");
    }
  });

  if (outcome === "sent") {
    return (
      <p ref={focusOnArrival} tabIndex={-1} className="text-base leading-relaxed text-foreground outline-none">
        {isMs
          ? "Kami telah menerima permohonan anda. Jika anda tidak menerima maklum balas dalam masa dua minggu, mesej penyelaras kami melalui WhatsApp."
          : "We have your application. If you have not heard from us in two weeks, message our coordinator on WhatsApp."}
      </p>
    );
  }

  return (
    // Send waits for the page's script (`isReady`), without which the details would go nowhere.
    // `post`, so that a browser that sends them all the same does not put them in the web address.
    <form method="post" noValidate onSubmit={send} className="space-y-6">
      <p className="text-sm font-medium leading-relaxed text-foreground">
        {isMs
          ? "Bawah 18 tahun? Sila minta ibu bapa atau penjaga anda menghantar borang ini dengan butiran hubungan mereka sendiri, menulis “bawah 18 tahun” dalam nota, dan datang bersama anda."
          : "Under 18? Please ask your parent or guardian to send this form with their own contact details, to write “under 18” in the note, and to come with you."}
      </p>

      <Field id="volunteer-name" label={isMs ? "Nama penuh" : "Full name"} error={mistake("name")}>
        <Input autoComplete="name" {...control("name")} />
      </Field>

      <div className={FIELD_ROW_CLASS}>
        <Field id="volunteer-phone" label={isMs ? "Nombor telefon" : "Phone number"} error={mistake("phone")}>
          <Input type="tel" autoComplete="tel" {...control("phone")} />
        </Field>
        <Field id="volunteer-email" label={isMs ? "E-mel" : "Email"} error={mistake("email")}>
          <Input type="email" autoComplete="email" {...control("email")} />
        </Field>
      </div>

      <CheckboxGroup
        id="volunteer-help"
        legend={isMs ? "Bagaimanakah anda ingin membantu?" : "How would you like to help?"}
        error={mistake("helpTypes")}
      >
        {Object.entries(HELP_LABELS).map(([type, label]) => (
          <CheckboxRow key={type} value={type} {...register("helpTypes", { deps: "availableDays" })}>
            {say(label)}
          </CheckboxRow>
        ))}
        <p className="text-sm text-muted-foreground">
          {isMs ? "Ingin menjaga haiwan buat sementara waktu di rumah? " : "Want to foster an animal at home? "}
          <Link href="/adoption" className="font-semibold text-foreground underline underline-offset-2">
            {isMs ? "Gunakan borang adopsi" : "Use the adoption form"}
          </Link>
        </p>
      </CheckboxGroup>

      <CheckboxGroup
        id="volunteer-days"
        legend={isMs ? "Hari manakah yang sesuai untuk anda?" : "Which days suit you?"}
        hint={
          isMs
            ? "Hanya perlu jika anda memilih sesi berkala."
            : "Only needed if you chose regular sessions."
        }
        error={mistake("availableDays")}
        className="grid grid-cols-2 gap-x-4 sm:grid-cols-4"
      >
        {Object.entries(DAY_LABELS).map(([day, label]) => (
          <CheckboxRow key={day} value={day} {...register("availableDays")}>
            {say(label)}
          </CheckboxRow>
        ))}
      </CheckboxGroup>

      <Field
        id="volunteer-notes"
        label={isMs ? "Nota (pilihan)" : "Note (optional)"}
        hint={
          isMs
            ? "Contohnya: waktu yang sesuai, kawasan kucing atau anjing, atau nama dan saiz kumpulan anda."
            : "For example: times that suit you, the cat or dog area, or your group's name and size."
        }
        error={mistake("notes")}
      >
        <Textarea {...control("notes", true)} />
      </Field>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {isMs
          ? "Kami menggunakan butiran ini untuk menghubungi anda dan mengatur masa anda boleh membantu. Kakitangan pusat perlindungan yang menguruskan sukarelawan akan membacanya. Kami memadamkan permohonan anda daripada laman web ini kira-kira sebulan selepas ia diterima. Untuk melihat, membetulkan atau memadamkan butiran anda, mesej kami melalui WhatsApp. "
          : "We use these details to contact you and arrange when you can help. Shelter staff who handle volunteers read them. We remove your application from this website about a month after it arrives. To see, correct or remove your details, message us on WhatsApp. "}
        <Link
          href="/privacy"
          target="_blank"
          className="font-semibold text-foreground underline underline-offset-2"
        >
          {isMs
            ? "Baca notis privasi kami dalam bahasa Inggeris (dibuka dalam tab baharu)"
            : "Read our privacy notice (opens in a new tab)"}
        </Link>
      </p>

      <div>
        <CheckboxRow
          aria-invalid={errors.consent ? true : undefined}
          aria-describedby={errors.consent ? "volunteer-consent-error" : undefined}
          {...register("consent")}
        >
          <span className="block">
            {isMs
              ? "Pusat perlindungan boleh menyimpan butiran ini dan menghubungi saya tentang kerja sukarela. "
              : "The shelter may keep these details and contact me about volunteering. "}
          </span>
          <span className="block">
            {isMs
              ? "Saya berumur 18 tahun ke atas, atau saya ibu bapa atau penjaga kepada orang yang ingin menjadi sukarelawan."
              : "I am 18 or older, or I am the parent or guardian of the person who wants to volunteer."}
          </span>
        </CheckboxRow>
        {errors.consent && (
          <p id="volunteer-consent-error" role="alert" className="mt-1 text-sm font-medium text-destructive">
            {say(MISTAKES.consent)}
          </p>
        )}
      </div>

      {outcome === "unconfirmed" && (
        <p
          ref={focusOnArrival}
          tabIndex={-1}
          className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm font-medium text-destructive"
        >
          {isMs
            ? "Kami tidak dapat mengesahkan bahawa permohonan anda telah disimpan. Tunggu beberapa minit dan cuba lagi. Jika masih gagal, mesej kami melalui WhatsApp, atau muat semula halaman ini dan isi borang sekali lagi."
            : "We could not confirm that your application was saved. Wait a few minutes and try again. If it still fails, message us on WhatsApp, or reload this page and fill in the form again."}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={!isReady || isSubmitting}>
          {isMs ? "Hantar" : "Send"}
        </Button>
        {/* Always on the page, so that a screen reader reads the text when it appears. */}
        <p role="status" className="text-sm text-muted-foreground">
          {isSubmitting && t("common.submitting")}
        </p>
      </div>
    </form>
  );
}

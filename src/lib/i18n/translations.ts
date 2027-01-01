import { SHELTER_PHONE_DISPLAY } from "@/lib/domain/shelterIdentity";
export type Language = "en" | "ms";

/** Every leaf of the dictionary as a dot path, e.g. `home.step1Title`. */
type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

export type TranslationKey = Leaves<TranslationDictionary>;

export interface TranslationDictionary {
  nav: {
    adoptablePets: string;
    donate: string;
    donateOnly: string;
    trackApplication: string;
    bulletins: string;
    adoptOrFoster: string;
    volunteer: string;
    matchQuiz: string;
    visitingHours: string;
    transparency: string;
    sponsorWall: string;
    sponsorPortal: string;
    animals: string;
    needs: string;
    bulletinsShort: string;
    transparencyShort: string;
    getInvolved: string;
    faq: string;
    corporateCsr: string;
    donateShort: string;
    mainNavigation: string;
    openMenu: string;
  };
  common: {
    freeAdoption: string;
    available: string;
    pending: string;
    adopted: string;
    inRehabilitation: string;
    statusUnknown: string;
    rehabStage: string;
    rehabProgress: string;
    sponsorMe: string;
    dogs: string;
    cats: string;
    all: string;
    male: string;
    female: string;
    puppyKitten: string;
    young: string;
    adult: string;
    senior: string;
    low: string;
    moderate: string;
    high: string;
    search: string;
    searchPlaceholder: string;
    resetFilters: string;
    darkMode: string;
    languageSelector: string;
    scrollLeft: string;
    scrollRight: string;
    petSelectionCarousel: string;
    carouselRole: string;
    slideRole: string;
    details: string;
    apply: string;
    sponsor: string;
    sharePet: string;
    linkCopied: string;
    back: string;
    backToAllPets: string;
    close: string;
    submitting: string;
    next: string;
    copy: string;
    copied: string;
  };
  hero: {
    tnrmHeadline: string;
  };
  home: {
    bulletinsTitle: string;
    availableTitle: string;
    viewAllPets: string;
    galleryLoading: string;
    howItWorksTitle: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    protocol1Title: string;
    protocol1Desc: string;
    protocol2Title: string;
    protocol2Desc: string;
    protocol3Title: string;
    protocol3Desc: string;
    protocol4Title: string;
    protocol4Desc: string;
  };
  pets: {
    title: string;
    subtitle: string;
    titleAdopt: string;
    subtitleAdopt: string;
    titleFoster: string;
    subtitleFoster: string;
    genderFilter: string;
    ageFilter: string;
    sizeFilter: string;
    statusFilter: string;
    trackFilter: string;
    trackAdoptable: string;
    trackRehabilitation: string;
    trackAlumni: string;
    noResultsTitle: string;
    noResultsDesc: string;
  };
  petDetail: {
    unavailableTitle: string;
    unavailableDesc: string;
    unavailableRetry: string;
    adoptionFee: string;
    intakeDate: string;
    rescueNarrative: string;
    vetClearanceTitle: string;
    vaccinatedTitle: string;
    vaccinatedSub: string;
    spayedTitle: string;
    spayedSub: string;
    chippedTitle: string;
    chippedSub: string;
    specialCareTitle: string;
    compatibilityTitle: string;
    goodWithDogs: string;
    goodWithCats: string;
    goodWithKids: string;
    energyLevel: string;
    good: string;
    noDogs: string;
    noCats: string;
    kidSafe: string;
    adultsOnly: string;
    trainingTitle: string;
    houseTrained: string;
    litterBoxTrained: string;
    leashTrained: string;
    sanctuaryLocationHours: string;
    sanctuaryAddress: string;
    applyToAdopt: string;
    applyToFoster: string;
    adoptionPending: string;
    underCareNotice: string;
    underCareNoticePlain: string;
    updatesTitle: string;
    noUpdates: string;
    whatsAppUs: string;
    sponsorCare: string;
    sponsoredBySupporters: string;
    sponsoredByOneSupporter: string;
    fullySponsored: string;
    sponsorAnyway: string;
    fundingProgress: string;
    fundingProgressLabel: string;
    careProgram: string;
    sponsorSupported: string;
    underCare: string;
    tabAbout: string;
    tabStatus: string;
    tabUpdates: string;
    tabSupport: string;
    sponsorPetPerksTitle: string;
    sponsorPetPerksDesc: string;
    fosterInquiryTitle: string;
    fosterInquiryDesc: string;
    fosterWhatsAppBtn: string;
  };
  medicalTimeline: {
    title: string;
    subtitle: string;
    verifiedBy: string;
    noRecords: string;
  };
  adoptionForm: {
    title: string;
    titleWithPet: string;
    subtitle: string;
    selectedPetLabel: string;
    applicantNameLabel: string;
    applicantNamePlaceholder: string;
    emailLabel: string;
    phoneLabel: string;
    addressLabel: string;
    addressPlaceholder: string;
    housingTypeLabel: string;
    fencedYardLabel: string;
    currentPetsLabel: string;
    currentPetDetailsLabel: string;
    currentPetDetailsPlaceholder: string;
    householdExperienceLabel: string;
    notesLabel: string;
    notesPlaceholder: string;
    termsAgreement: string;
    submitButton: string;
    successTitle: string;
    nextStepsTitle: string;
    nextStep1: string;
    nextStep2: string;
    referenceCodeLabel: string;
    referenceCodeHint: string;
    nextStep3Prefix: string;
    nextStep3Suffix: string;
    trackNow: string;
    identificationLabel: string;
    identificationHint: string;
    landlordApprovalLabel: string;
    landlordApprovalHint: string;
    vetClinicLabel: string;
    vetClinicPlaceholder: string;
    dailyAloneHoursLabel: string;
    homeVisitAgreement: string;
  };
  tracking: {
    title: string;
    subtitle: string;
    refLabel: string;
    refPlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    button: string;
    loadingButton: string;
    timelineTitle: string;
    step1: string;
    step1Sub: string;
    step2: string;
    step2Sub: string;
    step3: string;
    step3Sub: string;
    step4: string;
    step4Sub: string;
    step5: string;
    step5Sub: string;
    meetGreetTitle: string;
    dateTimeLabel: string;
    formatLabel: string;
    locationLabel: string;
    virtualMeeting: string;
    inPersonMeeting: string;
    joinMeetingBtn: string;
    viewMapBtn: string;
    approvedTitle: string;
    checklistTitle: string;
    checklistItem1: string;
    checklistItem2: string;
    checklistItem3: string;
    reviewTitle: string;
    reviewDesc: string;
    closedTitle: string;
    closedDesc: string;
    viewOtherPetsBtn: string;
    helplineTitle: string;
    helplineHours: string;
    whatsAppBtn: string;
    callBtn: string;
  };
  donations: {
    selectTierLabel: string;
    customAmountLabel: string;
    frequencyOneTime: string;
    frequencyMonthly: string;
    taxReliefNoticeDesc: string;
    donorNameLabel: string;
    donorEmailLabel: string;
    donorPhoneLabel: string;
    donorNotesLabel: string;
    bankTransferTitle: string;
    bankDetailsOnWhatsApp: string;
    bankDetailsAfterPledge: string;
    bankDetailsChooseThenPledge: string;
    bankHintAfterPledge: string;
    bankHintAccountShown: string;
    accountHolderLabel: string;
    copyAccountBtn: string;
    copiedBtn: string;
    bankNoticeVolunteerAccount: string;
    bankNoticeWishlistLink: string;
    bankNoticeClosing: string;
    bankNoticeWarning: string;
    duitNowInstructions: string;
    pledgeBtn: string;
    pledgeProcessing: string;
    choosePetTitle: string;
    choosePetSubtitle: string;
    choosePetTitleGift: string;
    choosePetSubtitleGift: string;
    generalSanctuaryFund: string;
    generalSanctuaryFundDesc: string;
    companionTierTitle: string;
    perkMonthlyUpdates: string;
    perkDigitalCertificate: string;
    perkSanctuaryVisits: string;
  };
  bulletins: {
    title: string;
    subtitle: string;
    allNoticesTitle: string;
    categoryUrgentNeed: string;
    categoryClinic: string;
    categoryEvent: string;
    categoryHappyTail: string;
    categoryAnnouncement: string;
    pinned: string;
    postedBy: string;
    goToNotice: string;
    previousNotice: string;
    nextNotice: string;
    noUpdates: string;
  };
  footer: {
    orgDesc: string;
    quickLinksTitle: string;
    visitingHoursTitle: string;
    closedMondays: string;
    locationContactTitle: string;
    address: string;
    privacyNotice: string;
    adoptionTerms: string;
    staffPortal: string;
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  en: {
    nav: {
      adoptablePets: "Adoptable Pets",
      donate: "Donate & Sponsor",
      donateOnly: "Donate",
      trackApplication: "Track Application Status",
      bulletins: "Shelter Bulletins",
      adoptOrFoster: "Adopt or Foster",
      volunteer: "Volunteer",
      matchQuiz: "Match Quiz",
      visitingHours: "Tue–Sun: 10:00 AM – 5:00 PM",
      transparency: "Where Your Money Goes",
      sponsorWall: "Public Sponsor Wall",
      sponsorPortal: "Sponsor Portal",
      animals: "Animals",
      needs: "Needs",
      bulletinsShort: "Bulletins",
      transparencyShort: "Transparency",
      getInvolved: "Get Involved",
      faq: "FAQ",
      corporateCsr: "Corporate CSR & Partnerships",
      donateShort: "Donate",
      mainNavigation: "Main navigation",
      openMenu: "Open navigation menu",
    },
    common: {
      freeAdoption: "100% Free Adoption",
      available: "Available",
      pending: "Pending",
      adopted: "Adopted",
      inRehabilitation: "In Rehabilitation",
      statusUnknown: "Status unknown",
      rehabStage: "Rehabilitation Stage",
      rehabProgress: "Recovery Progress",
      sponsorMe: "Sponsor Me",
      dogs: "Dogs",
      cats: "Cats",
      all: "All",
      male: "Male",
      female: "Female",
      puppyKitten: "Puppy / Kitten",
      young: "Young Adult",
      adult: "Mature Adult",
      senior: "Senior",
      low: "Low",
      moderate: "Moderate",
      high: "High",
      search: "Search",
      searchPlaceholder: "Search by name, breed, or personality tag...",
      resetFilters: "Reset Filters",
      darkMode: "Dark mode",
      languageSelector: "Language",
      scrollLeft: "Scroll left",
      scrollRight: "Scroll right",
      petSelectionCarousel: "Pet selection carousel",
      // `aria-roledescription` values: a screen reader says these in place of the role's name.
      carouselRole: "carousel",
      slideRole: "slide",
      details: "Details",
      apply: "Apply to Adopt",
      sponsor: "Sponsor Care",
      sharePet: "Share Pet",
      linkCopied: "Link Copied!",
      back: "Back",
      backToAllPets: "Back to All Pets",
      close: "Close",
      submitting: "Submitting...",
      next: "Next",
      copy: "Copy",
      copied: "Copied",
    },
    hero: {
      tnrmHeadline: "Coexistence through TNRM & Education",
    },
    home: {
      bulletinsTitle: "Latest Updates",
      availableTitle: "Adoptable Animals",
      viewAllPets: "View All Adoptable Pets",
      galleryLoading: "Loading rescue animals...",
      howItWorksTitle: "How to Adopt",
      step1Title: "Browse & Submit Application",
      step1Desc: "Browse our dogs and cats online or visit our sanctuary, then submit a short application. We check basic home suitability — landed vs high-rise pet guidelines, safe fencing, and household agreement.",
      step2Title: "Meet & Socialize",
      step2Desc: "Spend time interacting with the animal in our outdoor play yard or cat room. If you have resident pets, we arrange a structured, supervised introduction.",
      step3Title: "Finalize & Welcome Home",
      step3Desc: "Sign the adoption or foster agreement, with no commercial adoption fees. All animals are already vaccinated, microchipped, and spayed or neutered. If your circumstances ever change, we will always take the animal back.",
      protocol1Title: "Complete Veterinary Protocol",
      protocol1Desc: "Every rescue animal undergoes full veterinary health screening, spay/neuter surgery, core vaccinations (6-in-1 / FVRCP), internal deworming, and microchip registration before rehoming.",
      protocol2Title: "100% Free Adoption Policy",
      protocol2Desc: "We do not sell animals or charge commercial adoption fees. Rescues are placed into qualified homes purely based on lifestyle compatibility and animal welfare.",
      protocol3Title: "Post-Adoption Guidance & Safety Net",
      protocol3Desc: "Our team provides ongoing behavioral transition guidance. If an adopter's life circumstances ever change, we maintain an unconditional open-door policy to welcome the animal back.",
      protocol4Title: "Structured Premise & Lifestyle Review",
      protocol4Desc: "We verify basic living suitability (landed housing vs high-rise pet guidelines, fenced perimeter safety, and household consensus) to ensure a safe, lasting match.",
    },
    pets: {
      title: "Meet Our Animals",
      subtitle: "Browse the rescued dogs and cats at our sanctuary.",
      titleAdopt: "Animals to Adopt",
      subtitleAdopt: "Rescued dogs and cats looking for a permanent home.",
      titleFoster: "Animals to Foster",
      subtitleFoster: "Rescued dogs and cats who are still building confidence around people. A foster home gives them the quiet, consistent socialisation they need before adoption.",
      genderFilter: "Gender",
      ageFilter: "Age Group",
      sizeFilter: "Size",
      statusFilter: "Status",
      trackFilter: "Filter by care track",
      trackAdoptable: "Adoptable",
      trackRehabilitation: "In Rehabilitation",
      trackAlumni: "Adopted",
      noResultsTitle: "No animals match your search filters",
      noResultsDesc: "Try adjusting your filter criteria or clear all filters to see all adoptable rescues.",
    },
    petDetail: {
      unavailableTitle: "We can't show this animal right now",
      unavailableDesc:
        "Our records are out of reach. This does not mean the animal has been adopted or removed. Please wait a few minutes and try again.",
      unavailableRetry: "Try again",
      adoptionFee: "Adoption Fee",
      intakeDate: "Rescue Intake Date",
      rescueNarrative: "Rescue Narrative & Background",
      vetClearanceTitle: "Veterinary Clearance & Medical Status",
      vaccinatedTitle: "Core Vaccinated",
      vaccinatedSub: "DHPPi / FVRCP series",
      spayedTitle: "Spayed / Neutered",
      spayedSub: "Certified sterile",
      chippedTitle: "Microchipped",
      chippedSub: "Registered ISO ID",
      specialCareTitle: "Special Care Note",
      compatibilityTitle: "Household Compatibility & Temperament",
      goodWithDogs: "Dogs",
      goodWithCats: "Cats",
      goodWithKids: "Children",
      energyLevel: "Energy Level",
      good: "Good",
      noDogs: "No Dogs",
      noCats: "No Cats",
      kidSafe: "Kid-Safe",
      adultsOnly: "Adults Only",
      trainingTitle: "Training",
      houseTrained: "House Trained",
      litterBoxTrained: "Litter Box Trained",
      leashTrained: "Leash Trained",
      sanctuaryLocationHours: "Sanctuary Location & Visiting Hours",
      sanctuaryAddress: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor • Open Tue–Sun: 10:00 AM – 5:00 PM",
      applyToAdopt: "Apply to Adopt",
      applyToFoster: "Apply to Foster",
      adoptionPending: "Adoption Pending",
      underCareNotice:
        "Under veterinary care — not yet available for adoption. Sponsorship funds this animal's treatment.",
      underCareNoticePlain: "Under veterinary care — not yet available for adoption.",
      updatesTitle: "Progress Updates",
      noUpdates: "No progress updates have been recorded yet.",
      whatsAppUs: "WhatsApp Us",
      sponsorCare: "Sponsor Care",
      sponsoredBySupporters: "Currently sponsored by {count} supporters",
      sponsoredByOneSupporter: "Currently sponsored by 1 supporter",
      fullySponsored: "Fully Sponsored — View Others",
      sponsorAnyway: "Sponsor anyway",
      fundingProgress: "{funded} of {goal} raised for care",
      fundingProgressLabel: "{percent}% of care costs funded",
      careProgram: "Care Program",
      sponsorSupported: "Sponsor Supported",
      underCare: "Under Care",
      tabAbout: "About Me",
      tabStatus: "Status & Health",
      tabUpdates: "Updates Feed",
      tabSupport: "Support & Inquiry",
      sponsorPetPerksTitle: "Monthly Rescue Companion (RM 30/mo)",
      sponsorPetPerksDesc: "Sponsor this rescue animal monthly to receive personalized updates and help fund ongoing care.",
      fosterInquiryTitle: "Foster-to-Adopt & Care Inquiry",
      fosterInquiryDesc: "This animal is in clinical rehabilitation. Inquire about temporary fostering or meet-and-greet when recovered.",
      fosterWhatsAppBtn: "Inquire via WhatsApp",
    },
    medicalTimeline: {
      title: "Rescue Intake & Medical Care Timeline",
      subtitle: "Verified chronological clinical history, diagnostic screenings, treatments, and veterinary clearances.",
      verifiedBy: "Verified by",
      noRecords: "No veterinary records yet.",
    },
    adoptionForm: {
      title: "Hope for Strays Adoption Application",
      titleWithPet: "Adoption Application for",
      subtitle: "Applications take about 5 minutes. Our volunteer coordinators will review and follow up within 1–2 business days.",
      selectedPetLabel: "Selected Rescue Animal",
      applicantNameLabel: "Full Name (as per IC / Passport) *",
      applicantNamePlaceholder: "e.g. Nurul Huda binti Ahmad",
      emailLabel: "Email Address *",
      phoneLabel: "Contact Phone Number (WhatsApp accessible) *",
      addressLabel: "Residential Address (State & Postcode) *",
      addressPlaceholder: "e.g. No. 24, Jalan SS 2/10, 47300 Petaling Jaya, Selangor",
      housingTypeLabel: "Housing & Accommodation Type *",
      fencedYardLabel: "Perimeter Fencing & Gate Security *",
      currentPetsLabel: "Current Resident Household Pets *",
      currentPetDetailsLabel: "Resident Pets Details (Breeds, Ages, Neutered Status)",
      currentPetDetailsPlaceholder: "e.g. 1 spayed female local cat (3 yrs), vaccinated.",
      householdExperienceLabel: "Pet Ownership Experience *",
      notesLabel: "Household Daily Routine & Living Notes (Optional)",
      notesPlaceholder: "Share details about daily schedule, exercise arrangements, and who will look after the pet during work hours...",
      termsAgreement: "I agree to the Shelter Adoption Terms, confirm all household members consent, and promise never to abandon or commercially breed this animal.",
      submitButton: "Submit 100% Free Adoption Application",
      successTitle: "Adoption Application Submitted!",
      nextStepsTitle: "What happens next?",
      nextStep1: "Our adoption team will review your application within 24–48 hours.",
      nextStep2: "We will contact you via WhatsApp to arrange an in-person Meet & Greet at our sanctuary.",
      referenceCodeLabel: "Your reference code",
      referenceCodeHint: "Save this code. You will need it, together with your email address, to track your application.",
      nextStep3Prefix: "Track live status anytime at",
      nextStep3Suffix: "using your reference code and email.",
      trackNow: "Track my application",
      identificationLabel: "NRIC or Passport Number *",
      identificationHint: "Used only to verify your identity at handover. Never shown on the public tracking page.",
      landlordApprovalLabel: "Landlord Approval *",
      landlordApprovalHint: "Tenancy agreements in Malaysia often restrict pets. We ask so nobody has to return an animal later.",
      vetClinicLabel: "Preferred Veterinary Clinic *",
      vetClinicPlaceholder: "e.g. Klinik Haiwan SS2, Petaling Jaya",
      dailyAloneHoursLabel: "Hours Alone on a Normal Weekday *",
      homeVisitAgreement: "I consent to a pre-adoption home check and a follow-up visit by a shelter volunteer.",
    },
    tracking: {
      title: "Track Application Status",
      subtitle: "Enter your reference ID to see where your application stands.",
      refLabel: "Application Reference ID *",
      refPlaceholder: "e.g. HFS-APP-202609-K7QM",
      emailLabel: "Applicant Email Address *",
      emailPlaceholder: "your.email@example.com",
      button: "Check Application Status",
      loadingButton: "Querying Records...",
      timelineTitle: "Adoption Review Timeline",
      // Unnumbered: the tracking rail renders the position from the milestone
      // list, so inserting a step cannot leave these labels counting wrongly.
      step1: "Received",
      step1Sub: "In Queue",
      step2: "Review",
      step2Sub: "Coordinator Screen",
      step3: "Meet & Greet",
      step3Sub: "Interaction",
      step4: "Home Visit",
      step4Sub: "Safety Check",
      step5: "Decision",
      step5Sub: "Homebound",
      meetGreetTitle: "Scheduled Meet & Greet Appointment",
      dateTimeLabel: "Date & Time:",
      formatLabel: "Format:",
      locationLabel: "Location / Link:",
      virtualMeeting: "Virtual Video Call",
      inPersonMeeting: "In-Person Shelter Visit",
      joinMeetingBtn: "Join Video Meeting →",
      viewMapBtn: "View Location on Google Maps",
      approvedTitle: "Congratulations! Your Adoption is Approved!",
      checklistTitle: "Checklist for Adoption Day:",
      checklistItem1: "Original IC or Passport for adoption charter signing.",
      checklistItem2: "Pet carrier (for cats) or secure collar/leash (for dogs).",
      checklistItem3: "Complete free vaccination & microchip registration transfer.",
      reviewTitle: "Review Currently in Progress",
      reviewDesc: "Our team is reviewing your household profile. We will reach out via WhatsApp or email to confirm a Meet & Greet time slot.",
      closedTitle: "Application Status: Closed",
      closedDesc: "Thank you for your interest. After evaluating all submissions and the specific temperament requirements of this rescue, we were unable to proceed with this match.",
      viewOtherPetsBtn: "View Other Available Rescues",
      helplineTitle: "Hope for Strays Sanctuary & Helpline",
      helplineHours: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor • Hours: Tue – Sun 10am – 5pm",
      whatsAppBtn: "WhatsApp Coordinator",
      callBtn: SHELTER_PHONE_DISPLAY,
    },
    donations: {
      selectTierLabel: "Select Giving Tier",
      customAmountLabel: "Or Enter Custom Amount (MYR)",
      frequencyOneTime: "One-time Donation",
      frequencyMonthly: "Monthly Rescue Hero",
      taxReliefNoticeDesc: "Provide your name and email so we can confirm your pledge.",
      donorNameLabel: "Donor Full Name",
      donorEmailLabel: "Email Address",
      donorPhoneLabel: "Phone Number (WhatsApp updates)",
      donorNotesLabel: "Special Message / Donor Wishes (Optional)",
      bankTransferTitle: "Direct Bank Transfer",
      bankDetailsOnWhatsApp: "Contact us on WhatsApp for transfer details.",
      bankDetailsAfterPledge: "Record your pledge first. You then get a reference to quote on WhatsApp for the account details.",
      bankDetailsChooseThenPledge: "Choose bank transfer as how you are paying and record your pledge first. You then get a reference to quote on WhatsApp for the account details.",
      bankHintAfterPledge: "How to transfer appears once your pledge is recorded.",
      bankHintAccountShown: "Transfer to the bank account shown.",
      accountHolderLabel: "Account Holder",
      copyAccountBtn: "Copy Bank Account",
      copiedBtn: "Copied!",
      bankNoticeVolunteerAccount: "As we do not have an official bank account, any monetary donations will be channelled through one of our volunteers’ personal bank accounts. These donations will be used to support the running of the rehabilitation house, primarily to cover medical-related expenses. All incoming donations and outgoing expenses will be documented for transparency and accountability. If you are uncomfortable with this arrangement, we also welcome in-kind donations (as listed in the",
      bankNoticeWishlistLink: "supplies wishlist",
      bankNoticeClosing: ").",
      bankNoticeWarning: "Only use the bank account and DuitNow QR shown on this page. We will never ask you to transfer to a different account — message us on WhatsApp if anything looks different.",
      duitNowInstructions: "Scan using Maybank MAE, CIMB Clicks, Touch 'n Go eWallet, Public Bank, or any Malaysian banking app.",
      pledgeBtn: "Complete Donation Pledge",
      pledgeProcessing: "Recording Pledge...",
      choosePetTitle: "Dedicate Sponsorship to a Specific Animal",
      choosePetSubtitle: "Select an animal under sanctuary care or sponsor our general rescue fund",
      choosePetTitleGift: "Dedicate Your Gift to a Specific Animal",
      choosePetSubtitleGift: "Select an animal under sanctuary care or give to our general rescue fund",
      generalSanctuaryFund: "General Sanctuary Fund",
      generalSanctuaryFundDesc: "Allocates funds flexibly where urgently needed most across all animals",
      companionTierTitle: "Rescue Companion & Updates",
      perkMonthlyUpdates: "Monthly Photo & Video Progress Report",
      perkDigitalCertificate: "Personalized Digital Sponsorship Certificate",
      perkSanctuaryVisits: "Invitation to arrange occasional sanctuary visits",
    },
    bulletins: {
      title: "Shelter Bulletins",
      subtitle: "Official announcements, emergency foster appeals, and community adoption drive notices from our sanctuary.",
      allNoticesTitle: "All Bulletins",
      categoryUrgentNeed: "Urgent Foster / Need",
      categoryClinic: "Clinic / Vaccine",
      categoryEvent: "Event",
      categoryHappyTail: "Adoption Update",
      categoryAnnouncement: "Notice",
      pinned: "Pinned",
      postedBy: "Posted by:",
      goToNotice: "Show notice {n} of {total}",
      previousNotice: "Previous notice",
      nextNotice: "Next notice",
      noUpdates: "No updates to show right now.",
    },
    footer: {
      orgDesc: "An animal rescue serving Petaling Jaya and Selangor since 2016. Dedicated to rescuing, rehabilitating, and rehoming homeless dogs and cats.",
      quickLinksTitle: "Quick Links",
      visitingHoursTitle: "Visiting Hours",
      closedMondays: "Closed Mondays for sanctuary deep cleaning",
      locationContactTitle: "Location & Contact",
      address: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor, Malaysia",
      privacyNotice: "Privacy Notice (PDPA)",
      adoptionTerms: "Adoption Terms",
      staffPortal: "Staff Portal",
    },
  },
  ms: {
    nav: {
      adoptablePets: "Haiwan Angkat",
      donate: "Derma & Penajaan",
      donateOnly: "Derma",
      trackApplication: "Semak Status Permohonan",
      bulletins: "Buletin Pusat Perlindungan",
      adoptOrFoster: "Adopsi atau Asuh",
      volunteer: "Sukarelawan",
      matchQuiz: "Kuiz Padanan",
      visitingHours: "Sel–Ahad: 10:00 PG – 5:00 PTG",
      transparency: "Ke Mana Wang Anda Pergi",
      sponsorWall: "Dinding Penaja Awam",
      sponsorPortal: "Portal Penaja",
      animals: "Haiwan",
      needs: "Keperluan",
      bulletinsShort: "Buletin",
      transparencyShort: "Ketelusan",
      getInvolved: "Sertai Kami",
      faq: "Soalan Lazim",
      corporateCsr: "CSR Korporat & Kerjasama",
      donateShort: "Derma",
      mainNavigation: "Navigasi utama",
      openMenu: "Buka menu navigasi",
    },
    common: {
      freeAdoption: "Adopsi 100% Percuma",
      available: "Tersedia",
      pending: "Sedang Diproses",
      adopted: "Telah Diadopsi",
      inRehabilitation: "Dalam Pemulihan",
      statusUnknown: "Status tidak diketahui",
      rehabStage: "Peringkat Pemulihan",
      rehabProgress: "Kemajuan Pemulihan",
      sponsorMe: "Tajai Saya",
      dogs: "Anjing",
      cats: "Kucing",
      all: "Semua",
      male: "Jantan",
      female: "Betina",
      puppyKitten: "Anak Haiwan",
      young: "Dewasa Muda",
      adult: "Dewasa Matang",
      senior: "Warga Emas",
      low: "Rendah",
      moderate: "Sederhana",
      high: "Tinggi",
      search: "Cari",
      searchPlaceholder: "Cari mengikut nama, baka, atau personaliti...",
      resetFilters: "Set Semula",
      darkMode: "Mod gelap",
      languageSelector: "Bahasa",
      scrollLeft: "Tatal ke kiri",
      scrollRight: "Tatal ke kanan",
      petSelectionCarousel: "Karusel pilihan haiwan",
      carouselRole: "karusel",
      slideRole: "slaid",
      details: "Maklumat",
      apply: "Mohon Adopsi",
      sponsor: "Taja Rawatan",
      sharePet: "Kongsi Profil",
      linkCopied: "Pautan Disalin!",
      back: "Kembali",
      backToAllPets: "Kembali ke Senarai Haiwan",
      close: "Tutup",
      submitting: "Menghantar...",
      next: "Seterusnya",
      copy: "Salin",
      copied: "Disalin",
    },
    hero: {
      tnrmHeadline: "Kewujudan Bersama melalui TNRM & Pendidikan",
    },
    home: {
      bulletinsTitle: "Kemas Kini Terkini",
      availableTitle: "Haiwan Sedia Diadopsi",
      viewAllPets: "Lihat Semua Haiwan Sedia Diadopsi",
      galleryLoading: "Memuatkan haiwan reskue...",
      howItWorksTitle: "Cara Adopsi",
      step1Title: "Semak & Hantar Permohonan",
      step1Desc: "Lihat profil anjing & kucing reskue kami secara dalam talian atau kunjungi santuari kami. Hantar borang ringkas — kami menyemak kesesuaian asas kediaman anda (pagar selamat, garis panduan bangunan bertingkat, persetujuan isi rumah).",
      step2Title: "Sesi Suai Kenal & Interaksi",
      step2Desc: "Luangkan masa berinteraksi bersama haiwan pilihan di kawasan riadah luar atau bilik kucing. Pengenalan terselia disediakan jika anda mempunyai haiwan sedia ada.",
      step3Title: "Tandatangan Perjanjian & Bawa Pulang",
      step3Desc: "Tandatangani perjanjian adopsi atau asuhan tanpa sebarang yuran adopsi komersial. Semua haiwan telah lengkap divaksin, dipasang cip mikro dan dimandulkan. Jika keadaan hidup anda berubah, kami sentiasa menerima haiwan itu kembali.",
      protocol1Title: "Protokol Veterinar Lengkap",
      protocol1Desc: "Setiap haiwan menjalani pemeriksaan kesihatan lengkap, pembedahan pemandulan, vaksinasi teras 6-dalam-1 / FVRCP, ubat cacing, dan mikrocip sebelum adopsi.",
      protocol2Title: "Polisi Adopsi Percuma 100%",
      protocol2Desc: "Kami tidak menjual haiwan atau mengenakan yuran adopsi komersial. Penempatan dibuat berdasarkan keserasian gaya hidup dan kebajikan haiwan.",
      protocol3Title: "Bimbingan & Jaring Keselamatan",
      protocol3Desc: "Kami menyediakan bimbingan tingkah laku berterusan. Jika situasi hidup pengadopsi berubah, kami mengekalkan polisi pintu terbuka tanpa syarat untuk menerima semula haiwan.",
      protocol4Title: "Semakan Kediaman & Keselamatan",
      protocol4Desc: "Kami menyemak kesesuaian asas kediaman (pagar selamat, kelulusan bangunan bertingkat) bagi memastikan persekitaran hidup yang kekal dan selamat.",
    },
    pets: {
      title: "Kenali Haiwan Kami",
      subtitle: "Lihat anjing dan kucing reskue di santuari kami.",
      titleAdopt: "Haiwan untuk Diadopsi",
      subtitleAdopt: "Anjing dan kucing reskue yang mencari rumah kekal.",
      titleFoster: "Haiwan untuk Diasuh",
      subtitleFoster: "Anjing dan kucing reskue yang masih membina keyakinan dengan manusia. Rumah asuhan memberi mereka sosialisasi yang tenang dan konsisten sebelum diadopsi.",
      genderFilter: "Jantina",
      ageFilter: "Kumpulan Umur",
      sizeFilter: "Saiz",
      statusFilter: "Status",
      trackFilter: "Tapis mengikut trek penjagaan",
      trackAdoptable: "Sedia Diadopsi",
      trackRehabilitation: "Dalam Pemulihan",
      trackAlumni: "Telah Diadopsi",
      noResultsTitle: "Tiada haiwan sepadan dengan tapisan carian anda",
      noResultsDesc: "Cuba laraskan kriteria tapisan anda atau set semula tapisan untuk melihat semua haiwan.",
    },
    petDetail: {
      unavailableTitle: "Kami tidak dapat memaparkan haiwan ini buat masa ini",
      unavailableDesc:
        "Rekod kami tidak dapat dicapai. Ini tidak bermakna haiwan ini telah diadopsi atau dikeluarkan. Sila tunggu beberapa minit dan cuba lagi.",
      unavailableRetry: "Cuba lagi",
      adoptionFee: "Yuran Adopsi",
      intakeDate: "Tarikh Penyelamatan / Kemasukan",
      rescueNarrative: "Kisah Penyelamatan & Latar Belakang",
      vetClearanceTitle: "Pengesahan Veterinar & Status Perubatan",
      vaccinatedTitle: "Lengkap Vaksin",
      vaccinatedSub: "Siri DHPPi / FVRCP",
      spayedTitle: "Telah Dimandulkan",
      spayedSub: "Disahkan steril",
      chippedTitle: "Cip Mikro Dipasang",
      chippedSub: "Daftar ID ISO 15-Digit",
      specialCareTitle: "Nota Penjagaan Khusus",
      compatibilityTitle: "Keserasian Isi Rumah & Personaliti",
      goodWithDogs: "Anjing Lain",
      goodWithCats: "Kucing Lain",
      goodWithKids: "Kanak-kanak",
      energyLevel: "Tahap Tenaga",
      good: "Sesuai",
      noDogs: "Tidak Sesuai",
      noCats: "Tidak Sesuai",
      kidSafe: "Mesra Kanak-kanak",
      adultsOnly: "Dewasa Sahaja",
      trainingTitle: "Latihan",
      houseTrained: "Terlatih Tandas",
      litterBoxTrained: "Terlatih Guna Kotak Pasir",
      leashTrained: "Terlatih Berjalan Bertali",
      sanctuaryLocationHours: "Lokasi Pusat Perlindungan & Waktu Lawatan",
      sanctuaryAddress: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor • Buka Sel–Ahad: 10:00 PG – 5:00 PTG",
      applyToAdopt: "Mohon untuk Adopsi",
      applyToFoster: "Mohon untuk Asuh",
      adoptionPending: "Adopsi Sedang Diproses",
      underCareNotice:
        "Dalam rawatan veterinar — belum tersedia untuk adopsi. Tajaan membiayai rawatan haiwan ini.",
      underCareNoticePlain: "Dalam rawatan veterinar — belum tersedia untuk adopsi.",
      updatesTitle: "Kemas Kini Kemajuan",
      noUpdates: "Tiada kemas kini kemajuan direkodkan setakat ini.",
      whatsAppUs: "Hubungi WhatsApp",
      sponsorCare: "Taja Rawatan",
      sponsoredBySupporters: "Kini ditaja oleh {count} penyumbang",
      sponsoredByOneSupporter: "Kini ditaja oleh 1 penyumbang",
      fullySponsored: "Tajaan Penuh — Lihat Haiwan Lain",
      sponsorAnyway: "Taja juga",
      fundingProgress: "{funded} daripada {goal} terkumpul untuk rawatan",
      fundingProgressLabel: "{percent}% kos rawatan telah terkumpul",
      careProgram: "Program Rawatan",
      sponsorSupported: "Perlu Penajaan",
      underCare: "Dalam Rawatan",
      tabAbout: "Tentang Saya",
      tabStatus: "Status & Kesihatan",
      tabUpdates: "Kemas Kini Kemajuan",
      tabSupport: "Sokong & Pertanyaan",
      sponsorPetPerksTitle: "Rakan Penaja Bulanan (RM 30/bln)",
      sponsorPetPerksDesc: "Taja haiwan reskue ini setiap bulan untuk menerima kemas kini peribadi dan membiayai rawatan berterusan.",
      fosterInquiryTitle: "Pertanyaan Asuhan & Penjagaan",
      fosterInquiryDesc: "Haiwan ini sedang dalam pemulihan klinikal. Hubungi untuk asuhan sementara atau suai kenal selepas pulih.",
      fosterWhatsAppBtn: "Pertanyaan melalui WhatsApp",
    },
    medicalTimeline: {
      title: "Garis Masa Penyelamatan & Penjagaan Veterinar",
      subtitle: "Rekod klinikal kronologi disahkan, saringan diagnostik, rawatan, dan pengesahan veterinar.",
      verifiedBy: "Disahkan oleh",
      noRecords: "Belum ada rekod veterinar.",
    },
    adoptionForm: {
      title: "Borang Permohonan Adopsi Hope for Strays",
      titleWithPet: "Borang Permohonan Adopsi untuk",
      subtitle: "Borang mengambil masa sekitar 5 minit. Penyelaras sukarelawan kami akan menyemak dan menghubungi anda dalam 1–2 hari bekerja.",
      selectedPetLabel: "Haiwan Reskue Pilihan",
      applicantNameLabel: "Nama Penuh (mengikut Kad Pengenalan / Pasport) *",
      applicantNamePlaceholder: "cth. Nurul Huda binti Ahmad",
      emailLabel: "Alamat E-mel *",
      phoneLabel: "Nombor Telefon Bimbit (boleh WhatsApp) *",
      addressLabel: "Alamat Kediaman (Negeri & Poskod) *",
      addressPlaceholder: "cth. No. 24, Jalan SS 2/10, 47300 Petaling Jaya, Selangor",
      housingTypeLabel: "Jenis Kediaman & Tempat Tinggal *",
      fencedYardLabel: "Keselamatan Pagar & Pintu Masuk *",
      currentPetsLabel: "Haiwan Peliharaan Sedia Ada di Rumah *",
      currentPetDetailsLabel: "Maklumat Haiwan Sedia Ada (Baka, Umur, Status Mandul)",
      currentPetDetailsPlaceholder: "cth. 1 ekor kucing tempatan betina telah dimandulkan (3 tahun), divaksin.",
      householdExperienceLabel: "Pengalaman Memelihara Haiwan *",
      notesLabel: "Rutin Harian & Nota Kediaman (Pilihan)",
      notesPlaceholder: "Kongsikan jadual harian, susunan senaman, dan siapa yang menjaga haiwan semasa waktu bekerja...",
      termsAgreement: "Saya bersetuju dengan Syarat Adopsi Pusat Perlindungan, mengesahkan semua ahli keluarga bersetuju, dan berjanji tidak akan mengabaikan atau membiak haiwan ini secara komersial.",
      submitButton: "Hantar Permohonan Adopsi 100% Percuma",
      successTitle: "Permohonan Adopsi Telah Dihantar!",
      nextStepsTitle: "Apakah langkah seterusnya?",
      nextStep1: "Pasukan adopsi kami akan menyemak permohonan anda dalam tempoh 24–48 jam.",
      nextStep2: "Kami akan menghubungi anda melalui WhatsApp untuk menetapkan sesi Suai Kenal di pusat perlindungan.",
      referenceCodeLabel: "Kod rujukan anda",
      referenceCodeHint: "Simpan kod ini. Anda memerlukannya, bersama alamat e-mel anda, untuk menyemak permohonan anda.",
      nextStep3Prefix: "Semak status terkini pada bila-bila masa di",
      nextStep3Suffix: "menggunakan kod rujukan dan e-mel anda.",
      trackNow: "Semak permohonan saya",
      identificationLabel: "Nombor Kad Pengenalan atau Pasport *",
      identificationHint: "Digunakan hanya untuk mengesahkan identiti anda semasa serahan. Tidak sekali-kali dipaparkan di halaman semakan awam.",
      landlordApprovalLabel: "Kelulusan Tuan Rumah *",
      landlordApprovalHint: "Perjanjian sewa di Malaysia sering mengehadkan haiwan peliharaan. Kami bertanya supaya tiada sesiapa perlu memulangkan haiwan kemudian.",
      vetClinicLabel: "Klinik Veterinar Pilihan *",
      vetClinicPlaceholder: "cth. Klinik Haiwan SS2, Petaling Jaya",
      dailyAloneHoursLabel: "Tempoh Bersendirian pada Hari Bekerja Biasa *",
      homeVisitAgreement: "Saya bersetuju dengan pemeriksaan rumah sebelum adopsi dan lawatan susulan oleh sukarelawan pusat perlindungan.",
    },
    tracking: {
      title: "Semak Status Permohonan",
      subtitle: "Masukkan ID rujukan anda untuk melihat status permohonan.",
      refLabel: "Nombor Rujukan Permohonan *",
      refPlaceholder: "cth. HFS-APP-202609-K7QM",
      emailLabel: "Alamat E-mel Pemohon *",
      emailPlaceholder: "emel.anda@example.com",
      button: "Semak Status Permohonan",
      loadingButton: "Menyemak Rekod...",
      timelineTitle: "Garis Masa Semakan Adopsi",
      step1: "Diterima",
      step1Sub: "Dalam Giliran",
      step2: "Semakan",
      step2Sub: "Saringan Penyelaras",
      step3: "Suai Kenal",
      step3Sub: "Interaksi",
      step4: "Lawatan Rumah",
      step4Sub: "Pemeriksaan Keselamatan",
      step5: "Keputusan",
      step5Sub: "Ke Rumah Baharu",
      meetGreetTitle: "Temu Janji Sesi Suai Kenal",
      dateTimeLabel: "Tarikh & Masa:",
      formatLabel: "Format:",
      locationLabel: "Lokasi / Pautan:",
      virtualMeeting: "Panggilan Video Maya",
      inPersonMeeting: "Lawatan Fizikal ke Pusat Perlindungan",
      joinMeetingBtn: "Sertai Panggilan Video →",
      viewMapBtn: "Lihat Lokasi di Google Maps",
      approvedTitle: "Tahniah! Permohonan Adopsi Anda Telah Diluluskan!",
      checklistTitle: "Senarai Semak Hari Adopsi:",
      checklistItem1: "Kad Pengenalan atau Pasport asal untuk tandatangan piagam adopsi.",
      checklistItem2: "Kotak pembawa haiwan (untuk kucing) atau kolar & tali leher (untuk anjing).",
      checklistItem3: "Pemindahan pendaftaran vaksin percuma & cip mikro.",
      reviewTitle: "Semakan Sedang Dijalankan",
      reviewDesc: "Pasukan kami sedang menyemak profil isi rumah anda. Kami akan menghubungi anda melalui WhatsApp atau emel untuk menetapkan sesi Suai Kenal.",
      closedTitle: "Status Permohonan: Ditutup",
      closedDesc: "Terima kasih atas minat anda. Selepas menilai semua permohonan dan keperluan personaliti haiwan ini, kami tidak dapat meneruskan pemadanan ini pada masa ini.",
      viewOtherPetsBtn: "Lihat Haiwan Lain yang Tersedia",
      helplineTitle: "Pusat Perlindungan & Talian Bantuan Hope for Strays",
      helplineHours: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor • Waktu: Sel – Ahad 10pg – 5ptg",
      whatsAppBtn: "WhatsApp Penyelaras",
      callBtn: SHELTER_PHONE_DISPLAY,
    },
    donations: {
      selectTierLabel: "Pilih Pakej Sumbangan",
      customAmountLabel: "Atau Masukkan Jumlah Tersuai (MYR)",
      frequencyOneTime: "Sumbangan Sekali Sahaja",
      frequencyMonthly: "Wira Reskue Bulanan",
      taxReliefNoticeDesc: "Sila masukkan nama dan emel anda supaya kami boleh mengesahkan ikrar anda.",
      donorNameLabel: "Nama Penuh Penderma",
      donorEmailLabel: "Alamat E-mel",
      donorPhoneLabel: "Nombor Telefon (makluman WhatsApp)",
      donorNotesLabel: "Mesej Khas / Harapan Penderma (Pilihan)",
      bankTransferTitle: "Pindahan Bank Terus",
      bankDetailsOnWhatsApp: "Hubungi kami di WhatsApp untuk butiran pindahan.",
      bankDetailsAfterPledge: "Rekodkan ikrar anda dahulu. Anda kemudian mendapat rujukan untuk dicatat di WhatsApp bagi butiran akaun.",
      bankDetailsChooseThenPledge: "Pilih pindahan bank sebagai cara pembayaran dan rekodkan ikrar anda dahulu. Anda kemudian mendapat rujukan untuk dicatat di WhatsApp bagi butiran akaun.",
      bankHintAfterPledge: "Cara membuat pindahan dipaparkan selepas ikrar anda direkodkan.",
      bankHintAccountShown: "Pindahkan ke akaun bank yang dipaparkan.",
      accountHolderLabel: "Pemegang Akaun",
      copyAccountBtn: "Salin No. Akaun",
      copiedBtn: "Disalin!",
      bankNoticeVolunteerAccount: "Oleh sebab kami tidak mempunyai akaun bank rasmi, sebarang sumbangan kewangan akan disalurkan melalui akaun bank peribadi salah seorang sukarelawan kami. Sumbangan ini akan digunakan untuk menyokong operasi rumah pemulihan, terutamanya untuk menampung perbelanjaan berkaitan perubatan. Semua sumbangan masuk dan perbelanjaan keluar akan didokumenkan demi ketelusan dan akauntabiliti. Jika anda tidak selesa dengan aturan ini, kami juga mengalu-alukan sumbangan barangan (seperti yang disenaraikan dalam",
      bankNoticeWishlistLink: "senarai keperluan",
      bankNoticeClosing: ").",
      bankNoticeWarning: "Hanya gunakan akaun bank dan QR DuitNow yang dipaparkan di halaman ini. Kami tidak akan meminta anda memindahkan wang ke akaun lain — hubungi kami melalui WhatsApp jika ada perkara yang mencurigakan.",
      duitNowInstructions: "Imbas menggunakan Maybank MAE, CIMB Clicks, Touch 'n Go eWallet, Public Bank, atau mana-mana aplikasi perbankan Malaysia.",
      pledgeBtn: "Sempurnakan Ikrar Sumbangan",
      pledgeProcessing: "Merekodkan Ikrar Sumbangan...",
      choosePetTitle: "Dedikasikan Penajaan Kepada Haiwan Tertentu",
      choosePetSubtitle: "Pilih haiwan di pusat perlindungan atau taja dana reskue am",
      choosePetTitleGift: "Dedikasikan Sumbangan Anda Kepada Haiwan Tertentu",
      choosePetSubtitleGift: "Pilih haiwan di pusat perlindungan atau sumbang kepada dana reskue am",
      generalSanctuaryFund: "Dana Am Pusat Perlindungan",
      generalSanctuaryFundDesc: "Menyalurkan dana ke bahagian paling mendesak untuk semua haiwan",
      companionTierTitle: "Rakan Penaja Reskue & Kemas Kini",
      perkMonthlyUpdates: "Laporan Kemajuan Foto & Video Bulanan",
      perkDigitalCertificate: "Sijil Penajaan Digital Rasmi",
      perkSanctuaryVisits: "Jemputan untuk mengatur lawatan suai kenal berkala",
    },
    bulletins: {
      title: "Buletin Pusat Perlindungan",
      subtitle: "Pengumuman rasmi, rayuan rumah asuhan kecemasan, dan notis program adopsi komuniti dari pusat perlindungan kami.",
      allNoticesTitle: "Semua Buletin",
      categoryUrgentNeed: "Asuhan Segera / Keperluan",
      categoryClinic: "Klinik / Vaksin",
      categoryEvent: "Program",
      categoryHappyTail: "Perkembangan Adopsi",
      categoryAnnouncement: "Notis",
      pinned: "Disemat",
      postedBy: "Dihantar oleh:",
      goToNotice: "Papar notis {n} daripada {total}",
      previousNotice: "Notis sebelumnya",
      nextNotice: "Notis seterusnya",
      noUpdates: "Tiada kemas kini untuk dipaparkan buat masa ini.",
    },
    footer: {
      orgDesc: "Kumpulan penyelamat haiwan yang berkhidmat di Petaling Jaya dan Selangor sejak 2016. Berdedikasi untuk menyelamatkan, merawat, dan mencarikan keluarga bagi anjing dan kucing terbiar.",
      quickLinksTitle: "Pautan Pantas",
      visitingHoursTitle: "Waktu Lawatan",
      closedMondays: "Tutup pada hari Isnin untuk sanitasi menyeluruh",
      locationContactTitle: "Lokasi & Hubungan",
      address: "No. 18, Jalan SS 2/72, 47300 Petaling Jaya, Selangor, Malaysia",
      privacyNotice: "Notis Privasi (PDPA)",
      adoptionTerms: "Syarat Adopsi",
      staffPortal: "Portal Staf",
    },
  },
};

export function getTranslation(
  lang: Language,
  path: string,
  fallback?: string,
  params?: Record<string, string | number>
): string {
  const dict = translations[lang] || translations.en;
  const fallbackDict = translations.en;

  const keys = path.split(".");
  let current: unknown = dict;
  let currentFallback: unknown = fallbackDict;

  for (const k of keys) {
    if (current && typeof current === "object" && k in current) {
      current = (current as Record<string, unknown>)[k];
    } else {
      current = undefined;
    }

    if (currentFallback && typeof currentFallback === "object" && k in currentFallback) {
      currentFallback = (currentFallback as Record<string, unknown>)[k];
    } else {
      currentFallback = undefined;
    }
  }

  let result = typeof current === "string" ? current : typeof currentFallback === "string" ? currentFallback : fallback || path;

  if (params) {
    Object.entries(params).forEach(([paramKey, paramVal]) => {
      result = result.replace(new RegExp(`{${paramKey}}`, "g"), String(paramVal));
    });
  }

  return result;
}


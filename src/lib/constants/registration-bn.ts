import type { BattingStyle, BowlingStyle, PlayingRole } from "@/types/league";

/**
 * Bengali (বাংলা) text for the public player registration form. English stays next to it everywhere, so people who read
 * either language can fill the form in. Option labels are "বাংলা (English)" so the stored value and the English label never change.
 */
export const PLAYING_ROLE_BN: Record<PlayingRole, string> = { batsman: "ব্যাটসম্যান", bowler: "বোলার", all_rounder: "অলরাউন্ডার", wicketkeeper: "উইকেটকিপার" };
export const BATTING_STYLE_BN: Record<BattingStyle, string> = { right_hand: "ডানহাতি ব্যাটসম্যান", left_hand: "বাঁহাতি ব্যাটসম্যান" };
export const BOWLING_STYLE_BN: Partial<Record<BowlingStyle, string>> = {
  none: "প্রযোজ্য নয়", right_arm_fast: "ডানহাতি ফাস্ট বোলার", right_arm_medium: "ডানহাতি মিডিয়াম পেস", right_arm_spin: "ডানহাতি স্পিনার",
  left_arm_fast: "বাঁহাতি ফাস্ট বোলার", left_arm_medium: "বাঁহাতি মিডিয়াম পেস", left_arm_spin: "বাঁহাতি স্পিনার",
};
export const optionLabel = (bn: string | undefined, en: string) => (bn ? `${bn} (${en})` : en);

export const CONSENT_TEXT_BN =
  "আমি নিশ্চিত করছি যে আমার দেওয়া তথ্য সত্য এবং আমি GPL-এর রেজিস্ট্রেশন গোপনীয়তা নীতিতে সম্মত। আমার ফোন নম্বর, ঠিকানা ও জন্ম তারিখ গোপন থাকবে এবং শুধু লিগ পরিচালনার কাজে ব্যবহৃত হবে। আবেদন অনুমোদিত হলে আমার নাম, গ্রাম, খেলার ভূমিকা ও ক্রিকেট-সংক্রান্ত তথ্য (এবং ছবির লিংক দিলে ছবিও) ওয়েবসাইটে সবার জন্য দেখানো হতে পারে। আমার বয়স ১৮ বছরের কম হলে আমার অভিভাবক সম্মতি দিয়েছেন।";

export const HOW_TO_APPLY_BN = [
  "তারকা (*) চিহ্নিত সব ঘর পূরণ করুন। বাংলা বা ইংরেজি, যেকোনো ভাষায় নাম ও ঠিকানা লিখতে পারেন।",
  "মোবাইল নম্বর ঠিকভাবে দিন (যেমন 01712345678)। পরে আবেদনের অবস্থা দেখতে এই নম্বর লাগবে।",
  "শেষে সম্মতির ঘরে টিক দিয়ে “আবেদন জমা দিন” বোতাম চাপুন।",
  "জমা দেওয়ার পর একটি রেফারেন্স কোড পাবেন। সেটি খাতায় লিখে রাখুন বা স্ক্রিনশট নিন।",
] as const;

/** One short Bengali hint per field, shown above the English validation message. */
export const FIELD_ERROR_BN: Record<string, string> = {
  seasonId: "মৌসুম বেছে নিন।",
  fullName: "আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।",
  dateOfBirth: "সঠিক জন্ম তারিখ দিন (বয়স ৮ থেকে ৮০ বছরের মধ্যে হতে হবে)।",
  phoneNumber: "সঠিক মোবাইল নম্বর দিন, যেমন 01712345678।",
  email: "সঠিক ইমেইল ঠিকানা দিন, অথবা ঘরটি খালি রাখুন।",
  village: "আপনার গ্রামের নাম লিখুন।",
  address: "আপনার পূর্ণ ঠিকানা লিখুন।",
  playingRole: "আপনার খেলার ভূমিকা বেছে নিন।",
  battingStyle: "আপনার ব্যাটিং স্টাইল বেছে নিন।",
  bowlingStyle: "বোলিং স্টাইল বেছে নিন।",
  preferredJerseyNumber: "জার্সি নম্বর ০ থেকে ৯৯-এর মধ্যে হতে হবে।",
  photoUrl: "ছবির সঠিক https লিংক দিন, অথবা ঘরটি খালি রাখুন।",
  previousExperience: "লেখাটি খুব বড় হয়ে গেছে, ছোট করুন।",
  previousTeam: "লেখাটি খুব বড় হয়ে গেছে, ছোট করুন।",
  additionalInformation: "লেখাটি খুব বড় হয়ে গেছে, ছোট করুন।",
  consent: "আবেদন করতে হলে গোপনীয়তা নীতিতে সম্মতির ঘরে টিক দিতে হবে।",
};

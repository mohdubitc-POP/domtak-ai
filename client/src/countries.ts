import type { DomTakOption } from './components/DomTakSelect';
import type { Lang } from './i18n';

export interface CountryEntry {
  value: string;
  ar: string;
  en: string;
}

export const GLOBAL_COUNTRIES: CountryEntry[] = [
  // Arab World & MENA
  { value: 'Saudi Arabia', ar: 'المملكة العربية السعودية', en: 'Saudi Arabia' },
  { value: 'United Arab Emirates', ar: 'الإمارات العربية المتحدة', en: 'United Arab Emirates (UAE)' },
  { value: 'Jordan', ar: 'الأردن', en: 'Jordan' },
  { value: 'Egypt', ar: 'مصر', en: 'Egypt' },
  { value: 'Kuwait', ar: 'الكويت', en: 'Kuwait' },
  { value: 'Qatar', ar: 'قطر', en: 'Qatar' },
  { value: 'Bahrain', ar: 'البحرين', en: 'Bahrain' },
  { value: 'Oman', ar: 'عُمان', en: 'Oman' },
  { value: 'Lebanon', ar: 'لبنان', en: 'Lebanon' },
  { value: 'Palestine', ar: 'فلسطين', en: 'Palestine' },
  { value: 'Iraq', ar: 'العراق', en: 'Iraq' },
  { value: 'Syria', ar: 'سوريا', en: 'Syria' },
  { value: 'Morocco', ar: 'المغرب', en: 'Morocco' },
  { value: 'Algeria', ar: 'الجزائر', en: 'Algeria' },
  { value: 'Tunisia', ar: 'تونس', en: 'Tunisia' },
  { value: 'Libya', ar: 'ليبيا', en: 'Libya' },
  { value: 'Yemen', ar: 'اليمن', en: 'Yemen' },
  { value: 'Sudan', ar: 'السودان', en: 'Sudan' },
  { value: 'Mauritania', ar: 'موريتانيا', en: 'Mauritania' },
  { value: 'Somalia', ar: 'الصومال', en: 'Somalia' },
  { value: 'Djibouti', ar: 'جيبوتي', en: 'Djibouti' },
  { value: 'Comoros', ar: 'جزر القمر', en: 'Comoros' },
  // Global Major Markets
  { value: 'United States', ar: 'الولايات المتحدة الأمريكية', en: 'United States (USA)' },
  { value: 'United Kingdom', ar: 'المملكة المتحدة (بريطانيا)', en: 'United Kingdom (UK)' },
  { value: 'Canada', ar: 'كندا', en: 'Canada' },
  { value: 'Germany', ar: 'ألمانيا', en: 'Germany' },
  { value: 'France', ar: 'فرنسا', en: 'France' },
  { value: 'Spain', ar: 'إسبانيا', en: 'Spain' },
  { value: 'Italy', ar: 'إيطاليا', en: 'Italy' },
  { value: 'Netherlands', ar: 'هولندا', en: 'Netherlands' },
  { value: 'Sweden', ar: 'السويد', en: 'Sweden' },
  { value: 'Switzerland', ar: 'سويسرا', en: 'Switzerland' },
  { value: 'Turkey', ar: 'تركيا', en: 'Turkey' },
  { value: 'Australia', ar: 'أستراليا', en: 'Australia' },
  { value: 'Japan', ar: 'اليابان', en: 'Japan' },
  { value: 'South Korea', ar: 'كوريا الجنوبية', en: 'South Korea' },
  { value: 'India', ar: 'الهند', en: 'India' },
  { value: 'Pakistan', ar: 'باكستان', en: 'Pakistan' },
  { value: 'Indonesia', ar: 'إندونيسيا', en: 'Indonesia' },
  { value: 'Malaysia', ar: 'ماليزيا', en: 'Malaysia' },
  { value: 'Singapore', ar: 'سنغافورة', en: 'Singapore' },
  { value: 'Brazil', ar: 'البرازيل', en: 'Brazil' },
  { value: 'Mexico', ar: 'المكسيك', en: 'Mexico' },
  { value: 'Argentina', ar: 'الأرجنتين', en: 'Argentina' },
  { value: 'South Africa', ar: 'جنوب أفريقيا', en: 'South Africa' },
  { value: 'Nigeria', ar: 'نيجيريا', en: 'Nigeria' },
  { value: 'Poland', ar: 'بولندا', en: 'Poland' },
  { value: 'Belgium', ar: 'بلجيكا', en: 'Belgium' },
  { value: 'Austria', ar: 'النمسا', en: 'Austria' },
  { value: 'Greece', ar: 'اليونان', en: 'Greece' },
  { value: 'Portugal', ar: 'البرتغال', en: 'Portugal' },
  { value: 'Norway', ar: 'النرويج', en: 'Norway' },
  { value: 'Denmark', ar: 'الدنمارك', en: 'Denmark' },
  { value: 'Ireland', ar: 'أيرلندا', en: 'Ireland' },
  { value: 'New Zealand', ar: 'نيوزيلندا', en: 'New Zealand' },
  { value: 'China', ar: 'الصين', en: 'China' },
  { value: 'Philippines', ar: 'الفلبين', en: 'Philippines' },
  { value: 'Thailand', ar: 'تايلاند', en: 'Thailand' }
];

export function getCountryOptions(lang: Lang, includeGlobal = false): DomTakOption[] {
  const ar = lang === 'ar';
  const list: DomTakOption[] = GLOBAL_COUNTRIES.map((c) => ({
    value: c.value,
    label: ar ? c.ar : c.en,
    sublabel: ar ? c.en : c.ar,
    keywords: `${c.ar} ${c.en} ${c.value}`
  }));
  if (includeGlobal) {
    return [
      {
        value: 'Global',
        label: ar ? 'عالمي — جميع الدول' : 'Global — All Countries',
        sublabel: ar ? 'All Countries' : 'جميع الدول',
        keywords: 'global all عالمي جميع الدول الكل'
      },
      ...list
    ];
  }
  return list;
}

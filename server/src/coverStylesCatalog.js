/**
 * DomTak.ai — Multi-Theme Cover Art & Visualizer Styles Catalog
 * Creators pick a curated visual theme AND layer their own custom prompt (AR/EN) on top.
 * Every theme preserves clean lower foreground when a live Beat-Synced Equalizer is selected.
 */

export const COVER_VISUAL_STYLES = [
  {
    id: 'oil_over_photo_relief',
    nameAr: 'رسم زيتي بارز فوق صورة واقعية',
    nameEn: 'Sculpted Oil-Over-Photo Relief',
    badgeAr: 'الأكثر تميزاً',
    badgeEn: 'Signature',
    descAr: 'بشرة وملامح واقعية بإضاءة ستوديو زرقاء وبرتقالية، مع طبقة دهان زيتي بارز فوق الملابس وخلفية مربعات شفافة.',
    descEn: 'Glossy hyper-realistic faces with studio rim light, sculpted oil-paint relief over garments, and luminous geometric mosaic.',
    previewUrl: '/images/styles/oil_over_photo_relief.png',
    swatchGradient: 'from-amber-500 via-orange-600 to-cyan-600',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Painterly photorealistic 3D-sculpted oil-paint overpainting over editorial studio photography, ${aspectLabel} 4K cover art. Hybrid technique: smooth glossy hyper-realistic human skin with dramatic electric-blue and warm amber rim lighting, combined with thick tactile sculpted impasto oil-paint relief brushstrokes layered directly over richly patterned fabric clothing. Subject: ${userPrompt}. Background: warm glowing sunset amber-orange gradient fading into a modern abstract geometric collage of varied overlapping translucent squares in amber, orange, electric-cyan, cobalt-blue, and crimson. ${
        reserveEqSpace
          ? 'Keep the lower 15% foreground visually clean and unobstructed with zero static waveform or equalizer bars.'
          : 'Balanced museum-grade framing.'
      } High-contrast cinematic studio glow, glossy oil-over-photo relief finish, zero text, no letters, no watermark.`
  },
  {
    id: 'afrofuturist_hyperreal_mosaic',
    nameAr: 'واقعية سينمائية وخلفية هندسية',
    nameEn: 'Afrofuturist Editorial Mosaic',
    badgeAr: 'ستوديو 8K',
    badgeEn: '8K Editorial',
    descAr: 'تصوير بورتريه ستوديو فائق الواقعية بعدسة 85mm مع ألوان جريئة وخلفية هندسية عصرية.',
    descEn: 'Razor-sharp 85mm commercial studio photography with vivid rim lighting over a modern vibrant geometric color-block backdrop.',
    previewUrl: '/images/styles/afrofuturist_hyperreal_mosaic.png',
    swatchGradient: 'from-cyan-500 via-blue-600 to-amber-500',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Hyper-realistic editorial studio photograph with Afrofuturist surreal color grading and stylized graphic mosaic backdrop, ${aspectLabel} 8K commercial album photography. Subject: ${userPrompt}. Smooth sculpted skin with dramatic cool electric-blue key light and warm orange rim light, tactile woven embroidered attire and metallic studio details. Background ONLY: bold flat-modern abstract geometric mosaic of glowing amber-orange, sunset-gold, electric-cyan, and deep cobalt squares. ${
        reserveEqSpace
          ? 'Keep the bottom edge clean with zero baked-in audio bars or waveforms.'
          : ''
      } Crisp 85mm cinema lens clarity, zero text, no watermark.`
  },
  {
    id: 'bold_popart_impasto',
    nameAr: 'بوب آرت جريء بضربات ريشة',
    nameEn: 'Bold Pop-Art Impasto',
    badgeAr: 'فني نابض',
    badgeEn: 'Vibrant Art',
    descAr: 'لوحة بوب آرت مفعمة بالطاقة بضربات ريشة زيتية بارزة وألوان متضادة مثالية للأغاني الإيقاعية.',
    descEn: 'Energetic oil-and-acrylic impasto pop-art painting with bold complementary colors and expressive brushwork.',
    previewUrl: '/images/styles/bold_popart_impasto.png',
    swatchGradient: 'from-rose-500 via-amber-500 to-teal-500',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Ultra-vibrant ${aspectLabel} digital impasto pop-art painting in bold contemporary music-poster fusion style. Subject: ${userPrompt}. Background: vibrant geometric mosaic of warm amber-orange, sunset-gold, electric-cyan, cobalt-blue, and crimson painted color blocks. Rich oil-and-acrylic impasto brushstrokes, hyper-saturated complementary palette, dramatic rim lighting. ${
        reserveEqSpace ? 'Clean lower foreground with no static equalizer bars.' : ''
      } Zero text, no letters, no watermark.`
  },
  {
    id: 'cyberpunk_neon_stage',
    nameAr: 'نيون مستقبلي وسايبربنك',
    nameEn: 'Cyberpunk Neon Stage',
    badgeAr: 'إلكتروني وراب',
    badgeEn: 'Synth & Rap',
    descAr: 'أجواء ليلية مستقبلية مع انعكاسات مطر، إضاءة نيون بنفسجية وسماوية، ومسرح صوتي ضخم.',
    descEn: 'Futuristic rainy night atmosphere with electric violet & cyan neon reflections, volumetric spotlights, and sleek stage glow.',
    previewUrl: null,
    swatchGradient: 'from-violet-600 via-fuchsia-600 to-cyan-500',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Cinematic futuristic cyberpunk music cover art, ${aspectLabel} 8K ultra-detailed photography. Subject: ${userPrompt}. Set on a sleek wet reflective nocturnal stage with volumetric electric-violet, magenta, and cyan neon spotlights cutting through soft atmospheric mist, chrome highlights, deep obsidian shadows, anamorphic lens flare. ${
        reserveEqSpace ? 'Keep the lower 15% dark and clean for a live equalizer overlay, zero baked-in waveforms.' : ''
      } Zero text, no letters, no watermark.`
  },
  {
    id: 'cinema_35mm_noir',
    nameAr: 'سينما 35mm درامية فاخرة',
    nameEn: '35mm Cinema Neo-Noir',
    badgeAr: 'درامي وطرب',
    badgeEn: 'Cinematic',
    descAr: 'إحساس فيلم سينمائي مصوّر على عدسة أنامورفيك 35mm بإضاءة ذهبية وظلال عميقة فاخرة.',
    descEn: 'Classic 35mm anamorphic cinema frame with rich film grain, golden tungsten key light, deep shadows, and moody elegance.',
    previewUrl: null,
    swatchGradient: 'from-amber-700 via-stone-800 to-teal-900',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Masterpiece 35mm anamorphic cinema still photograph, neo-noir luxury music cover, ${aspectLabel} 4K. Subject: ${userPrompt}. Moody chiaroscuro lighting with warm golden tungsten key light and cool teal-slate shadows, subtle authentic 35mm Kodak film grain, shallow depth of field, atmospheric haze, timeless emotional mood. ${
        reserveEqSpace ? 'Keep bottom 15% softly shadowed and unobstructed, no static waveform graphics.' : ''
      } Zero text, no watermark.`
  },
  {
    id: 'golden_desert_surrealism',
    nameAr: 'سريالية الصحراء الذهبية',
    nameEn: 'Golden Desert Surrealism',
    badgeAr: 'شرقي وخليجي',
    badgeEn: 'Arabian Luxury',
    descAr: 'كثبان صحراوية ذهبية وقت الغسق مع إضاءة سماوية حالمة وفخامة بصرية شرقية معاصرة.',
    descEn: 'Arabian golden dunes at twilight with ethereal celestial light rays, floating golden dust, and luxury modern Middle Eastern art direction.',
    previewUrl: null,
    swatchGradient: 'from-amber-400 via-orange-700 to-indigo-950',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Luxury Arabian golden desert surrealism album cover art, ${aspectLabel} 8K fine-art photography. Subject: ${userPrompt}. Sweeping sculpted golden sand dunes under a twilight indigo-and-amber sky, ethereal celestial light shafts, shimmering gold dust particles in the breeze, regal modern editorial styling. ${
        reserveEqSpace ? 'Leave lower 15% smooth and uncluttered, zero static audio bars.' : ''
      } Zero text, no letters, no watermark.`
  },
  {
    id: 'luxury_monochrome_editorial',
    nameAr: 'أبيض وأسود فاخر بلمسة ذهبية',
    nameEn: 'Luxury Monochrome Editorial',
    badgeAr: 'كلاسيكي راقي',
    badgeEn: 'High Fashion',
    descAr: 'بورتريه أبيض وأسود عالي التباين بأسلوب المجلات العالمية مع لمسة ضوء ذهبي دافئ.',
    descEn: 'High-fashion silver-gelatin black-and-white studio portrait with crisp contrast and a subtle selective warm gold accent.',
    previewUrl: null,
    swatchGradient: 'from-zinc-200 via-zinc-600 to-zinc-950',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `High-fashion luxury monochrome black-and-white editorial album cover photograph, ${aspectLabel} 8K medium-format Hasselblad studio portrait. Subject: ${userPrompt}. Dramatic silver-gelatin contrast, sculpted shadows, razor-sharp eyes and texture, with one subtle refined warm metallic gold highlight accent. ${
        reserveEqSpace ? 'Clean dark lower edge with zero static waveforms.' : ''
      } Zero text, no letters, no watermark.`
  },
  {
    id: 'dreamy_anime_lofi',
    nameAr: 'أنمي سينمائي حالم (Lo-Fi)',
    nameEn: 'Dreamy Cinematic Anime',
    badgeAr: 'لوفاي وأطفال',
    badgeEn: 'Anime & Chill',
    descAr: 'سماء غسق ساحرة وألوان دافئة مرسومة بعناية فائقة، مثالية لموسيقى الاسترخاء، اللوفاي، والأطفال.',
    descEn: 'Lush hand-painted cinematic anime illustration with twilight clouds, warm window glow, and magical atmosphere.',
    previewUrl: null,
    swatchGradient: 'from-sky-400 via-indigo-500 to-rose-400',
    buildPrompt: (userPrompt, aspectLabel, reserveEqSpace) =>
      `Breathtaking high-budget cinematic anime film still illustration, ${aspectLabel} 4K. Subject: ${userPrompt}. Luminous twilight sky with painted cumulus clouds, warm golden-hour rim light, sparkling dust motes, richly detailed painterly background, cozy emotional storytelling atmosphere. ${
        reserveEqSpace ? 'Keep lower 15% visually open with no baked-in equalizer bars.' : ''
      } Zero text, no letters, no watermark.`
  }
];

export const EQUALIZER_PRESETS = [
  {
    id: 'none',
    nameAr: 'بدون إيكولايزر (كفر نظيف)',
    nameEn: 'No Equalizer (Clean Cover)',
    descAr: 'كفر ثابت بجودة Full HD بدون أي مؤثر صوتي متحرك.',
    descEn: 'Clean Full HD cover video with zero moving equalizer overlay.'
  },
  {
    id: 'bottom_bars',
    nameAr: 'أعمدة الإيقاع السفلية',
    nameEn: 'Bottom Beat Bars',
    descAr: 'أعمدة طيف متوهجة أسفل الشاشة تتحرك لحظياً مع الإيقاع والبيس.',
    descEn: 'Glowing bottom spectrum bars reacting live to real-time bass & beat.'
  },
  {
    id: 'mirror_wave',
    nameAr: 'الموجة المتماثلة الأنيقة',
    nameEn: 'Minimal Mirror Wave',
    descAr: 'موجة صوتية انسيابية متماثلة تتراقص مع طاقة الأغنية.',
    descEn: 'Sleek symmetrical waveform dancing smoothly with track energy.'
  },
  {
    id: 'circular_pulse',
    nameAr: 'نبض الإيقاع الدائري',
    nameEn: 'Circular Bass Pulse',
    descAr: 'طاقة صوتية دائرية متوهجة تنبض مع كل ضربة إيقاع.',
    descEn: 'Glowing radial soundwave energy pulsing on every beat.'
  }
];

export const EQUALIZER_COLORS = [
  { id: 'cyan', nameAr: 'سماوي متوهج', nameEn: 'Electric Cyan', hex: '0x22d3ee', secondaryHex: '0xffffff' },
  { id: 'gold', nameAr: 'ذهبي دافئ', nameEn: 'Warm Gold', hex: '0xfbbf24', secondaryHex: '0xfef3c7' },
  { id: 'violet', nameAr: 'بنفسجي نيون', nameEn: 'Neon Violet', hex: '0xa855f7', secondaryHex: '0x22d3ee' },
  { id: 'white', nameAr: 'أبيض نقي', nameEn: 'Pure White', hex: '0xffffff', secondaryHex: '0x94a3b8' }
];

export function getCoverStyleById(styleId) {
  return COVER_VISUAL_STYLES.find((s) => s.id === styleId) || COVER_VISUAL_STYLES[0];
}

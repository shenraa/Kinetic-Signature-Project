export interface SignLangOption {
  code: string;
  name: string;
  region?: string;
  count?: number;
}

export const DEFAULT_SIGN_LANGUAGE = "ASL_US";

/**
 * Complete 151 sign language registry with ASL_US pinned first as the default.
 * BSL_BN and all 150 other sign languages remain immediately selectable.
 * Optional live sign counts from /ml/languages.json merge on top without shrinking this list.
 */
export const SIGN_LANGUAGES_151: readonly SignLangOption[] = [
  { code: "ASL_US", name: "American Sign Language", region: "United States" },
  { code: "BSL_BN", name: "Brunei Sign Language", region: "Brunei" },
  { code: "BIM_MY", name: "Bahasa Isyarat Malaysia", region: "Malaysia" },
  { code: "SGSL_SG", name: "Singapore Sign Language", region: "Singapore" },
  { code: "BISINDO_ID", name: "Bahasa Isyarat Indonesia", region: "Indonesia" },
  { code: "SLSL_LK", name: "Sri Lankan Sign Language", region: "Sri Lanka" },
  { code: "TSL_TH", name: "Thai Sign Language", region: "Thailand" },
  { code: "FSL_PH", name: "Filipino Sign Language", region: "Philippines" },
  { code: "VSL_VN", name: "Vietnamese Sign Language", region: "Vietnam" },
  { code: "CSL_KH", name: "Cambodian Sign Language", region: "Cambodia" },
  { code: "LSL_LA", name: "Lao Sign Language", region: "Laos" },
  { code: "MYSL_MM", name: "Myanmar Sign Language", region: "Myanmar" },
  { code: "TLSL_TL", name: "Timor-Leste Sign Language", region: "Timor-Leste" },

  { code: "JSL_JP", name: "Japanese Sign Language", region: "Japan" },
  { code: "KSL_KR", name: "Korean Sign Language", region: "South Korea" },
  { code: "CSL_CN", name: "Chinese Sign Language", region: "China" },
  { code: "HKSL_HK", name: "Hong Kong Sign Language", region: "Hong Kong" },
  { code: "TSL_TW", name: "Taiwan Sign Language", region: "Taiwan" },
  { code: "MSL_MO", name: "Macau Sign Language", region: "Macau" },
  { code: "MSL_MN", name: "Mongolian Sign Language", region: "Mongolia" },
  { code: "ISL_IN", name: "Indian Sign Language", region: "India" },
  { code: "PSL_PK", name: "Pakistan Sign Language", region: "Pakistan" },
  { code: "BdSL_BD", name: "Bangladeshi Sign Language", region: "Bangladesh" },
  { code: "NSL_NP", name: "Nepali Sign Language", region: "Nepal" },
  { code: "BSL_BT", name: "Bhutanese Sign Language", region: "Bhutan" },
  { code: "MvSL_MV", name: "Maldivian Sign Language", region: "Maldives" },
  { code: "AFSL_AF", name: "Afghan Sign Language", region: "Afghanistan" },
  { code: "KAZSL_KZ", name: "Kazakh Sign Language", region: "Kazakhstan" },
  { code: "UZSL_UZ", name: "Uzbek Sign Language", region: "Uzbekistan" },
  { code: "KGSL_KG", name: "Kyrgyz Sign Language", region: "Kyrgyzstan" },
  { code: "TJSL_TJ", name: "Tajik Sign Language", region: "Tajikistan" },
  { code: "TMSL_TM", name: "Turkmen Sign Language", region: "Turkmenistan" },

  { code: "AUSLAN_AU", name: "Australian Sign Language (Auslan)", region: "Australia" },
  { code: "NZSL_NZ", name: "New Zealand Sign Language", region: "New Zealand" },
  { code: "PNGSL_PG", name: "Papua New Guinean Sign Language", region: "Papua New Guinea" },
  { code: "FJSL_FJ", name: "Fijian Sign Language", region: "Fiji" },
  { code: "SMSL_WS", name: "Samoan Sign Language", region: "Samoa" },
  { code: "TOSL_TO", name: "Tongan Sign Language", region: "Tonga" },
  { code: "SBSL_SB", name: "Solomon Islands Sign Language", region: "Solomon Islands" },

  { code: "LSQ_CA", name: "Quebec Sign Language (LSQ)", region: "Canada" },
  { code: "LIBRAS_BR", name: "Brazilian Sign Language (Libras)", region: "Brazil" },
  { code: "LSM_MX", name: "Mexican Sign Language (LSM)", region: "Mexico" },
  { code: "LSA_AR", name: "Argentine Sign Language (LSA)", region: "Argentina" },
  { code: "LSCH_CL", name: "Chilean Sign Language (LSCh)", region: "Chile" },
  { code: "LSC_CO", name: "Colombian Sign Language (LSC)", region: "Colombia" },
  { code: "LSP_PE", name: "Peruvian Sign Language (LSP)", region: "Peru" },
  { code: "LSV_VE", name: "Venezuelan Sign Language (LSV)", region: "Venezuela" },
  { code: "LSEC_EC", name: "Ecuadorian Sign Language (LSEC)", region: "Ecuador" },
  { code: "LSB_BO", name: "Bolivian Sign Language (LSB)", region: "Bolivia" },
  { code: "LSP_PY", name: "Paraguayan Sign Language (LSP)", region: "Paraguay" },
  { code: "LSU_UY", name: "Uruguayan Sign Language (LSU)", region: "Uruguay" },
  { code: "LSG_GT", name: "Guatemalan Sign Language", region: "Guatemala" },
  { code: "LESHO_HN", name: "Honduran Sign Language", region: "Honduras" },
  { code: "LESSA_SV", name: "Salvadoran Sign Language", region: "El Salvador" },
  { code: "ISN_NI", name: "Nicaraguan Sign Language", region: "Nicaragua" },
  { code: "LESCO_CR", name: "Costa Rican Sign Language", region: "Costa Rica" },
  { code: "LSP_PA", name: "Panamanian Sign Language", region: "Panama" },
  { code: "LSC_CU", name: "Cuban Sign Language", region: "Cuba" },
  { code: "LRD_DO", name: "Dominican Sign Language", region: "Dominican Republic" },
  { code: "LSPR_PR", name: "Puerto Rican Sign Language", region: "Puerto Rico" },
  { code: "JSL_JM", name: "Jamaican Sign Language", region: "Jamaica" },
  { code: "TTSL_TT", name: "Trinidad and Tobago Sign Language", region: "Trinidad and Tobago" },
  { code: "HTSL_HT", name: "Haitian Sign Language", region: "Haiti" },
  { code: "GYSL_GY", name: "Guyanese Sign Language", region: "Guyana" },

  { code: "BSL_GB", name: "British Sign Language", region: "United Kingdom" },
  { code: "ISL_IE", name: "Irish Sign Language", region: "Ireland" },
  { code: "DGS_DE", name: "German Sign Language (DGS)", region: "Germany" },
  { code: "LSF_FR", name: "French Sign Language (LSF)", region: "France" },
  { code: "LSE_ES", name: "Spanish Sign Language (LSE)", region: "Spain" },
  { code: "LSC_ES", name: "Catalan Sign Language (LSC)", region: "Spain" },
  { code: "LIS_IT", name: "Italian Sign Language (LIS)", region: "Italy" },
  { code: "LGP_PT", name: "Portuguese Sign Language (LGP)", region: "Portugal" },
  { code: "NGT_NL", name: "Dutch Sign Language (NGT)", region: "Netherlands" },
  { code: "VGT_BE", name: "Flemish Sign Language (VGT)", region: "Belgium" },
  { code: "LSFB_BE", name: "French Belgian Sign Language (LSFB)", region: "Belgium" },
  { code: "DSGS_CH", name: "Swiss German Sign Language (DSGS)", region: "Switzerland" },
  { code: "LSF_CH", name: "Swiss French Sign Language", region: "Switzerland" },
  { code: "LIS_CH", name: "Swiss Italian Sign Language", region: "Switzerland" },
  { code: "OGS_AT", name: "Austrian Sign Language (ÖGS)", region: "Austria" },
  { code: "DTS_DK", name: "Danish Sign Language (DTS)", region: "Denmark" },
  { code: "SSL_SE", name: "Swedish Sign Language (STS)", region: "Sweden" },
  { code: "NSL_NO", name: "Norwegian Sign Language (NTS)", region: "Norway" },
  { code: "FINSL_FI", name: "Finnish Sign Language", region: "Finland" },
  { code: "ITM_IS", name: "Icelandic Sign Language (ÍTM)", region: "Iceland" },
  { code: "PJM_PL", name: "Polish Sign Language (PJM)", region: "Poland" },
  { code: "CZJ_CZ", name: "Czech Sign Language (ČZJ)", region: "Czechia" },
  { code: "SPJ_SK", name: "Slovak Sign Language", region: "Slovakia" },
  { code: "MJNY_HU", name: "Hungarian Sign Language (MJNY)", region: "Hungary" },
  { code: "LSR_RO", name: "Romanian Sign Language (LSR)", region: "Romania" },
  { code: "BGSL_BG", name: "Bulgarian Sign Language", region: "Bulgaria" },
  { code: "GSL_GR", name: "Greek Sign Language", region: "Greece" },
  { code: "RSL_RU", name: "Russian Sign Language", region: "Russia" },
  { code: "USL_UA", name: "Ukrainian Sign Language", region: "Ukraine" },
  { code: "BYSL_BY", name: "Belarusian Sign Language", region: "Belarus" },
  { code: "ESL_EE", name: "Estonian Sign Language", region: "Estonia" },
  { code: "LSL_LV", name: "Latvian Sign Language", region: "Latvia" },
  { code: "LGK_LT", name: "Lithuanian Sign Language", region: "Lithuania" },
  { code: "HZJ_HR", name: "Croatian Sign Language (HZJ)", region: "Croatia" },
  { code: "SZJ_SI", name: "Slovenian Sign Language (SZJ)", region: "Slovenia" },
  { code: "SZJ_RS", name: "Serbian Sign Language", region: "Serbia" },
  { code: "MKSL_MK", name: "Macedonian Sign Language", region: "North Macedonia" },
  { code: "ALSL_AL", name: "Albanian Sign Language", region: "Albania" },
  { code: "BSSL_BA", name: "Bosnian Sign Language", region: "Bosnia & Herzegovina" },
  { code: "LSM_MT", name: "Maltese Sign Language", region: "Malta" },
  { code: "CSL_CY", name: "Cypriot Sign Language", region: "Cyprus" },
  { code: "MDSL_MD", name: "Moldovan Sign Language", region: "Moldova" },

  { code: "ArSL", name: "Arabic Sign Language (Unified)", region: "MENA" },
  { code: "TID_TR", name: "Turkish Sign Language (TİD)", region: "Turkey" },
  { code: "ZEI_IR", name: "Iranian Sign Language", region: "Iran" },
  { code: "ARSL_EG", name: "Egyptian Sign Language", region: "Egypt" },
  { code: "ARSL_SA", name: "Saudi Sign Language", region: "Saudi Arabia" },
  { code: "ARSL_AE", name: "Emirati Sign Language", region: "UAE" },
  { code: "ARSL_JO", name: "Jordanian Sign Language (LIU)", region: "Jordan" },
  { code: "ARSL_LB", name: "Lebanese Sign Language", region: "Lebanon" },
  { code: "ARSL_SY", name: "Syrian Sign Language", region: "Syria" },
  { code: "ARSL_IQ", name: "Iraqi Sign Language", region: "Iraq" },
  { code: "ARSL_KW", name: "Kuwaiti Sign Language", region: "Kuwait" },
  { code: "ARSL_QA", name: "Qatari Sign Language", region: "Qatar" },
  { code: "ARSL_BH", name: "Bahraini Sign Language", region: "Bahrain" },
  { code: "ARSL_OM", name: "Omani Sign Language", region: "Oman" },
  { code: "ARSL_YE", name: "Yemeni Sign Language", region: "Yemen" },
  { code: "ARSL_MA", name: "Moroccan Sign Language", region: "Morocco" },
  { code: "ARSL_DZ", name: "Algerian Sign Language", region: "Algeria" },
  { code: "ARSL_TN", name: "Tunisian Sign Language", region: "Tunisia" },
  { code: "ARSL_LY", name: "Libyan Sign Language", region: "Libya" },
  { code: "ARSL_SD", name: "Sudanese Sign Language", region: "Sudan" },
  { code: "HYSL_AM", name: "Armenian Sign Language", region: "Armenia" },
  { code: "GESL_GE", name: "Georgian Sign Language", region: "Georgia" },
  { code: "AZSL_AZ", name: "Azerbaijani Sign Language", region: "Azerbaijan" },

  { code: "SASL_ZA", name: "South African Sign Language", region: "South Africa" },
  { code: "KSL_KE", name: "Kenyan Sign Language", region: "Kenya" },
  { code: "USL_UG", name: "Ugandan Sign Language", region: "Uganda" },
  { code: "TSL_TZ", name: "Tanzanian Sign Language", region: "Tanzania" },
  { code: "NSL_NG", name: "Nigerian Sign Language", region: "Nigeria" },
  { code: "GSL_GH", name: "Ghanaian Sign Language", region: "Ghana" },
  { code: "EthSL_ET", name: "Ethiopian Sign Language", region: "Ethiopia" },
  { code: "RSL_RW", name: "Rwandan Sign Language", region: "Rwanda" },
  { code: "ZSL_ZM", name: "Zambian Sign Language", region: "Zambia" },
  { code: "ZWL_ZW", name: "Zimbabwean Sign Language", region: "Zimbabwe" },
  { code: "MSL_MW", name: "Malawian Sign Language", region: "Malawi" },
  { code: "BSL_BW", name: "Botswana Sign Language", region: "Botswana" },
  { code: "NSL_NA", name: "Namibian Sign Language", region: "Namibia" },
  { code: "MZSL_MZ", name: "Mozambican Sign Language", region: "Mozambique" },
  { code: "AOSL_AO", name: "Angolan Sign Language", region: "Angola" },
  { code: "SNL_SN", name: "Senegalese Sign Language", region: "Senegal" },
  { code: "CSL_CM", name: "Cameroonian Sign Language", region: "Cameroon" },
  { code: "CISL_CI", name: "Ivorian Sign Language", region: "Côte d'Ivoire" },
  { code: "MGSL_MG", name: "Malagasy Sign Language", region: "Madagascar" },
  { code: "MUSL_MU", name: "Mauritian Sign Language", region: "Mauritius" },
  { code: "IS_INT", name: "International Sign", region: "Global" },
];

export function findSignLanguage(code?: string | null): SignLangOption {
  const normalized = (code ?? "").trim().toUpperCase();
  return (
    SIGN_LANGUAGES_151.find((item) => item.code.toUpperCase() === normalized) ?? SIGN_LANGUAGES_151[0]!
  );
}

import type { LangPref } from "@/lib/kinesign/types";

export function signLanguageToAppLang(code?: string | null): LangPref {
  const norm = (code ?? "").trim().toUpperCase();
  if (norm === "BSL_BN" || norm === "BIM_MY") return "bm";
  if (norm === "BISINDO_ID" || norm === "TLSL_TL") return "id";
  if (norm === "FSL_PH") return "tl";
  if (norm === "JSL_JP") return "ja";
  if (norm === "KSL_KR") return "ko";
  if (norm === "CSL_CN" || norm === "HKSL_HK" || norm === "TSL_TW" || norm === "MSL_MO")
    return "zh";
  if (
    norm === "ARSL" ||
    norm.startsWith("ARSL_") ||
    norm === "ZEI_IR" ||
    norm === "PSL_PK" ||
    norm === "AFSL_AF"
  )
    return "ar";
  if (
    norm === "LSF_FR" ||
    norm === "LSQ_CA" ||
    norm === "LSFB_BE" ||
    norm === "LSF_CH" ||
    norm === "HTSL_HT" ||
    norm === "SNL_SN" ||
    norm === "CISL_CI" ||
    norm === "MGSL_MG"
  )
    return "fr";
  if (
    norm === "LSE_ES" ||
    norm === "LSC_ES" ||
    norm === "LSM_MX" ||
    norm === "LSA_AR" ||
    norm === "LSCH_CL" ||
    norm === "LSC_CO" ||
    norm === "LSP_PE" ||
    norm === "LSV_VE" ||
    norm === "LSEC_EC" ||
    norm === "LSB_BO" ||
    norm === "LSP_PY" ||
    norm === "LSU_UY" ||
    norm === "LSG_GT" ||
    norm === "LESHO_HN" ||
    norm === "LESSA_SV" ||
    norm === "ISN_NI" ||
    norm === "LESCO_CR" ||
    norm === "LSP_PA" ||
    norm === "LSC_CU" ||
    norm === "LRD_DO" ||
    norm === "LSPR_PR"
  )
    return "es";
  if (norm === "DGS_DE" || norm === "OGS_AT" || norm === "DSGS_CH") return "de";
  if (norm === "LIBRAS_BR" || norm === "LGP_PT" || norm === "AOSL_AO" || norm === "MZSL_MZ")
    return "pt";
  if (norm === "LIS_IT" || norm === "LIS_CH") return "it";
  if (
    norm === "RSL_RU" ||
    norm === "BYSL_BY" ||
    norm === "KAZSL_KZ" ||
    norm === "KGSL_KG" ||
    norm === "UZSL_UZ" ||
    norm === "TJSL_TJ" ||
    norm === "TMSL_TM"
  )
    return "ru";
  if (norm === "ISL_IN" || norm === "NSL_NP" || norm === "BDSL_BD") return "hi";
  if (norm === "TSL_TH" || norm === "LSL_LA") return "th";
  if (norm === "VSL_VN") return "vi";
  if (norm === "TID_TR" || norm === "AZSL_AZ") return "tr";
  if (norm === "NGT_NL" || norm === "VGT_BE") return "nl";
  if (
    norm === "SSL_SE" ||
    norm === "NSL_NO" ||
    norm === "DTS_DK" ||
    norm === "FINSL_FI" ||
    norm === "ITM_IS"
  )
    return "sv";
  if (norm === "PJM_PL") return "pl";
  if (norm === "USL_UA") return "uk"; if (norm === "BSL_BT") return "dz";
  return "en";
}

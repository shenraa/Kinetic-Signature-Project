import { useApp } from "@/lib/kinesign/store";

import { KineLogoMark } from "@/components/kinesign/studio/StudioPrimitives";

/**
 * Editorial Overview, Story & Studio Credits page in the Nocturne Jade & Champagne palette.
 */
export function AboutView() {
  const { t1 } = useApp();

  const credits: { label: string; value: string; mono?: boolean }[] = [
    {
      label: t1("creditCreatorLabel"),
      value: t1("creditCreatorValue"),
    },
    {
      label: t1("creditVisionLabel"),
      value: t1("creditVisionValue"),
    },
    {
      label: t1("creditSpeechLabel"),
      value: t1("creditSpeechValue"),
    },
    {
      label: t1("creditReleaseLabel"),
      value: t1("creditReleaseValue"),
      mono: true,
    },
  ];

  return (
    <article className="mx-auto max-w-3xl py-2 sm:py-6">
      {/* Brand Lockup */}
      <header className="flex items-center gap-4 pb-8 sm:gap-5">
        <KineLogoMark className="size-[88px] shrink-0" />
        <div className="inline-flex flex-col items-start">
          <h2 className="font-sans text-4xl leading-none tracking-[-0.025em] text-[#F7F5F0] sm:text-5xl">
            <span className="font-normal">Kine</span>
            <span className="font-bold">Sign</span>
          </h2>
          <p className="mt-1.5 pl-[3px] font-sans text-[0.6875rem] font-medium uppercase leading-none tracking-[0.38em] text-[#E5C07B]">
            {t1("studioSub")}
          </p>
        </div>
      </header>

      {/* Overview & Origin Story */}
      <section className="pb-10">
        <h3 className="text-balance font-sans text-2xl font-semibold leading-tight tracking-[-0.02em] text-[#F7F5F0] sm:text-[2rem]">
          {t1("aboutHeadline")}
        </h3>

        <div className="mt-7 grid gap-6 sm:grid-cols-2 sm:gap-8">
          <div className="space-y-2">
            <p className="font-sans text-xs font-medium tracking-wide text-[#E5C07B]">
              {t1("aboutPurposeTitle")}
            </p>
            <p className="text-balance text-sm leading-relaxed text-[#8FA8B8]">
              {t1("aboutPurposeBody")}
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-sans text-xs font-medium tracking-wide text-[#E5C07B]">
              {t1("aboutCraftTitle")}
            </p>
            <p className="text-balance text-sm leading-relaxed text-[#8FA8B8]">
              {t1("aboutCraftBody")}
            </p>
          </div>
        </div>
      </section>

      {/* Studio Credits Ledger */}
      <section aria-labelledby="about-credits-heading">
        <h4
          id="about-credits-heading"
          className="mb-3 font-sans text-xs font-medium tracking-wide text-[#8FA8B8]/85"
        >
          {t1("aboutCreditsHeading")}
        </h4>
        <dl>
          {credits.map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-1 gap-1 border-b border-[#253037]/60 py-4 last:border-b-0 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-baseline sm:gap-8"
            >
              <dt className="font-sans text-xs font-medium text-[#8FA8B8]">{row.label}</dt>
              <dd
                className={
                  row.mono ? "text-balance font-sans text-sm font-medium tabular-nums text-[#E5C07B]"
                    : "text-balance font-sans text-sm font-medium text-[#F7F5F0]"
                }
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}



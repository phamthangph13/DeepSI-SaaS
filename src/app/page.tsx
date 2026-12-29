import { HeroShiftBoard } from '@/components/home/HeroShiftBoard';
import { RoleDirectory } from '@/components/home/RoleDirectory';
import { ITFlow } from '@/components/home/ITFlow';
import { ProblemCompare } from '@/components/home/ProblemCompare';
import { PricingSection } from '@/components/home/PricingSection';
import { FAQAccordion } from '@/components/home/FAQAccordion';
import { BottomConversionBand } from '@/components/home/BottomConversionBand';

export default function HomePage() {
  return (
    <>
      {/* Dark #001E2B Architectural Zone (MongoDB Top Cadence) */}
      <HeroShiftBoard />
      <RoleDirectory />
      <ITFlow />

      {/* Light #F8FAFC / #FFFFFF Zone */}
      <ProblemCompare />
      <PricingSection />
      <FAQAccordion />
      <BottomConversionBand />
    </>
  );
}

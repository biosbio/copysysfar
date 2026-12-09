import BenefitsGrid from "../components/BenefitsGrid";
import CTASection from "../components/CTASection";
import FeaturesGrid from "../components/FeaturesGrid";
import Footer from "../components/Footer";
import Header from "../components/Header";
import HeroSection from "../components/HeroSection";
import StatsCards from "../components/StatsCards";

export default function Home() {
  return (
    <div className="min-h-screen bg-white font-sans text-slate-900 antialiased">
      <Header />
      <main>
        <HeroSection />
        <FeaturesGrid />
        <BenefitsGrid />
        <StatsCards />
        <CTASection />
      </main>
      <Footer />
    </div>
  );
}

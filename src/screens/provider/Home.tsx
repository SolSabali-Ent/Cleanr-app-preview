import { RescheduleActionsHome } from "@/components/relationship/RescheduleActionsHome";
import TodayScreen from "../../app/provider/screens/TodayScreen";
import { ProviderNetworkValueCard } from "../../app/provider/components/ProviderNetworkValueCard";
import { RelationshipMessagesHomeCard } from "../../components/relationships/RelationshipMessagesHomeCard";

export function Home() {
  return (
    <>
      <RescheduleActionsHome audience="provider" />
      <TodayScreen />
      <RelationshipMessagesHomeCard variant="csp" />
      <ProviderNetworkValueCard />
    </>
  );
}

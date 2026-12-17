import { useNavigate } from "react-router";
import { useCart } from "../../context/cart-context";
import { useRestaurant } from "../../context/restaurant-context";
import { useRegister } from "../../context/register-context";
import { ELoyaltyType } from "../../graphql/customQueries";
import { Button } from "../../tabin/components/button";
import { ModalV2 } from "../../tabin/components/modalv2";
import "./loyaltyHeader.scss";
import { useState } from "react";
import { RewardsModal } from "../modals/rewardsModal";
import { LoyaltyDetails, LoyaltyTierProgress } from "./loyaltyDetails";
import { checkoutPath, loyaltyPath } from "../main";
import { getDollarString, getLoyaltyPointsString, getLoyaltyRewards, getLoyaltyTierStatus } from "../../util/util";

export const LoyaltyHeader = (props: { showRedeemButton: boolean }) => {
    const [modal, setModal] = useState<"details" | "redeem" | null>(null);
    const navigate = useNavigate();

    const { restaurant, loyaltyRewardPromotions } = useRestaurant();
    const { register } = useRegister();
    const { customerInformation, customerLoyaltyPoints, customerLoyaltyProgress, setCustomerLoyaltyPoints } = useCart();
    const loyalties = restaurant?.loyalties?.items ?? [];
    const isLoggedIn = customerLoyaltyPoints !== null;
    const firstProgramme = loyalties[0];
    const nextReward = loyalties.flatMap((loyalty) => {
        const points = isLoggedIn ? customerLoyaltyProgress[loyalty.id]?.points : 0;
        if (points === undefined) return [];
        return getLoyaltyRewards(loyalty, loyaltyRewardPromotions, register?.type)
            .filter((reward) => reward.available)
            .map((reward) => ({ name: reward.promotion.name, remaining: Math.max(0, reward.points - points) }));
    }).sort((a, b) => a.remaining - b.remaining)[0];

    const onLoyaltyLogout = () => setCustomerLoyaltyPoints(null);
    const onJoinRewards = () => navigate(loyaltyPath, { state: { returnTo: props.showRedeemButton ? checkoutPath : undefined } });
    const onCloseModal = () => setModal(null);

    return (
        <>
            <div className="loyalty-header pt-2 pr-3 pb-2 pl-3">
                <div className="loyalty-header-information">
                    <div className="loyalty-header-summary">
                        {isLoggedIn ? (
                            <>
                                <div className="text-grey">Hi {customerInformation?.firstName}!</div>
                                <div className="h2 mt-1">{getLoyaltyPointsString(customerLoyaltyPoints)}</div>
                            </>
                        ) : (
                            <div className="h3">Earn points and enjoy rewards!</div>
                        )}
                        {loyalties.length === 1 && firstProgramme?.type === ELoyaltyType.AMOUNT && firstProgramme.pointAmount > 0 && (
                            <div className="text-grey mt-1">Earn 1 point for every {getDollarString(firstProgramme.pointAmount)} spent</div>
                        )}
                    </div>
                    {isLoggedIn && loyalties.map((loyalty) => {
                        const status = getLoyaltyTierStatus(loyalty, customerLoyaltyProgress[loyalty.id]?.qualifyingPoints);
                        if (!status) return null;
                        return (
                            <div key={loyalty.id} className="loyalty-header-detail loyalty-header-tier pl-2">
                                <div className="h3">
                                    {loyalties.length > 1 && loyalty.name && `${loyalty.name} · `}
                                    {status.currentTier ? `${status.currentTier.name} tier` : "Earn points to reach your first tier"}
                                </div>
                                {status.currentTier && <div className="text-grey mt-1">{status.currentTier.bonusPercent}% extra points</div>}
                                <LoyaltyTierProgress status={status} />
                            </div>
                        );
                    })}
                    {nextReward && (
                        <div className="loyalty-header-detail loyalty-header-reward pl-2">
                            <div className="text-grey">{nextReward.remaining === 0 ? "Reward available" : "Next reward"}</div>
                            <div className="h3 mt-1" title={nextReward.name}>{nextReward.name}</div>
                            <div className="text-grey mt-1">
                                {nextReward.remaining === 0
                                    ? "Enough points to redeem"
                                    : `${nextReward.remaining.toLocaleString()} ${isLoggedIn ? "more " : ""}points to unlock`}
                            </div>
                        </div>
                    )}
                </div>
                <div className="loyalty-header-buttons-wrapper">
                    <div className="loyalty-header-buttons">
                        <Button className="loyalty-button" onClick={() => setModal("details")}>
                            View rewards
                        </Button>
                        {isLoggedIn ? (
                            <>
                                {props.showRedeemButton && (
                                    <Button className="loyalty-button" onClick={() => setModal("redeem")}>
                                        Redeem
                                    </Button>
                                )}
                                <Button className="loyalty-button" onClick={onLoyaltyLogout}>
                                    Logout
                                </Button>
                            </>
                        ) : (
                            <Button className="loyalty-button" onClick={onJoinRewards}>
                                Login or join
                            </Button>
                        )}
                    </div>
                    {isLoggedIn && !props.showRedeemButton && <div className="text-right">Redeem on checkout page</div>}
                </div>
            </div>
            {modal === "details" && (
                <ModalV2
                    isOpen
                    width="90%"
                    padding="24px"
                    onRequestClose={onCloseModal}
                    contentElement={(contentProps, children) => (
                        <div {...contentProps} style={{ ...contentProps.style, backgroundColor: "#000000", color: "#ffffff", borderColor: "rgba(255, 255, 255, 0.3)" }}>
                            {children}
                        </div>
                    )}
                >
                    <div className="h2 mb-2">Loyalty rewards</div>
                    <div className="loyalty-details-modal">
                        <LoyaltyDetails />
                    </div>
                </ModalV2>
            )}
            {modal === "redeem" && <RewardsModal isOpen onClose={onCloseModal} />}
        </>
    );
};

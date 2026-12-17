import { useEffect, useRef, useState } from "react";
import { useCart } from "../../context/cart-context";
import { useRestaurant } from "../../context/restaurant-context";
import { useRegister } from "../../context/register-context";
import { useGetPromotionLazyQuery } from "../../hooks/useGetPromotionLazyQuery";
import { CheckIfPromotionValidResponse, EOrderType } from "../../model/model";
import { Button } from "../../tabin/components/button";
import { ModalV2 } from "../../tabin/components/modalv2";
import { toast } from "../../tabin/components/toast";
import { getDollarString, getLoyaltyPointsString, getLoyaltyRewards } from "../../util/util";

import "./rewardsModal.scss";
interface IRewardsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export const RewardsModal = (props: IRewardsModalProps) => {
    const { restaurant, loyaltyRewardPromotions, loyaltyRewardPromotionsLoading, loyaltyRewardPromotionsError } = useRestaurant();
    const { register } = useRegister();
    const { setUserAppliedPromotions, setUserAppliedLoyaltyId, orderType, total, customerLoyaltyProgress } = useCart();

    const [error, setError] = useState("");
    const tempLoyaltyId = useRef<string | null>(null);

    const {
        getPromotionsByCode,
        data: getPromotionsByCodeData,
        error: getPromotionsByCodeError,
        loading: getPromotionsByCodeLoading,
    } = useGetPromotionLazyQuery();

    useEffect(() => {
        if (getPromotionsByCodeError) {
            setError("Could not apply discount code. Please try again later");
            return;
        }

        if (!getPromotionsByCodeData) return;
        const appliedPromotion = getPromotionsByCodeData[0];
        if (!appliedPromotion) {
            setError("Invalid promo code applied");
            return;
        }
        if (!orderType || !appliedPromotion.availableOrderTypes) {
            setError("Invalid order type");
            return;
        }
        if (!appliedPromotion.availableOrderTypes.includes(EOrderType[orderType])) {
            setError(`This code is not valid for ${orderType.toLowerCase()}. Please try another code`);
            return;
        }
        if (total < appliedPromotion.minSpend) {
            setError(`Minimum spend for this promotion is ${getDollarString(appliedPromotion.minSpend)}`);
            return;
        }

        const status = setUserAppliedPromotions([appliedPromotion]);
        if (status === CheckIfPromotionValidResponse.UNAVAILABLE) {
            setError("This code is currently unavailable. Please try again later");
        } else if (status === CheckIfPromotionValidResponse.EXPIRED) {
            setError("This code is expired. Please try another code");
        } else if (status === CheckIfPromotionValidResponse.INVALID_PLATFORM) {
            setError(`This code is not valid for ${register?.type?.toLowerCase() ?? "this platform"}. Please try another code`);
        } else {
            setUserAppliedLoyaltyId(tempLoyaltyId.current);
            toast.success("Your promotion has been applied!");
            props.onClose();
        }
    }, [getPromotionsByCodeData, getPromotionsByCodeError]);

    const onApply = async (loyaltyId: string, promoId: string, points: number) => {
        if (!restaurant) return;

        const availablePoints = customerLoyaltyProgress[loyaltyId]?.points;
        if (availablePoints === undefined || availablePoints < points) {
            toast.error("You do not have enough points to redeem this reward.");
            return;
        }

        const promotion = loyaltyRewardPromotions[promoId];

        if (!promotion?.code) {
            toast.error("Error in applying reward");
            return;
        }

        setError("");
        tempLoyaltyId.current = loyaltyId;
        await getPromotionsByCode({
            variables: {
                code: promotion.code,
                promotionRestaurantId: restaurant.id,
            },
        });
    };

    const loyaltyRewards = (restaurant?.loyalties?.items ?? [])
        .flatMap((loyalty) => getLoyaltyRewards(loyalty, loyaltyRewardPromotions, register?.type).map((reward) => ({ ...reward, loyaltyId: loyalty.id })))
        .filter(({ promotion }, index, rewards) => rewards.findIndex((reward) => reward.promotion.id === promotion.id) === index);

    return (
        <ModalV2 isOpen={props.isOpen} width="90%" padding="24px" onRequestClose={props.onClose}>
            <div className="h2 mb-2">Please select your reward</div>
            {loyaltyRewardPromotionsError ? (
                <div>Unable to load rewards at the moment.</div>
            ) : loyaltyRewardPromotionsLoading ? (
                <div>Loading rewards...</div>
            ) : loyaltyRewards.length > 0 ? (
                loyaltyRewards.map(({ loyaltyId, promotion, points, available }) => {
                    const progress = customerLoyaltyProgress[loyaltyId];
                    const remaining = progress ? Math.max(0, points - progress.points) : null;
                    return (
                        <div key={promotion.id} className="reward-promotion mb-2">
                            <div className="reward-promotion-name">
                                <div className="h3">{promotion.name}</div>
                                {promotion.minSpend > 0 && <div>Minimum spend {getDollarString(promotion.minSpend)}</div>}
                                {!available ? <div>Currently unavailable</div> : remaining !== null && remaining > 0 && <div>{remaining.toLocaleString()} more points to unlock</div>}
                            </div>
                            <div>{getLoyaltyPointsString(points)}</div>
                            <Button disabled={!available || remaining !== 0 || getPromotionsByCodeLoading} onClick={() => onApply(loyaltyId, promotion.id, points)}>
                                Apply
                            </Button>
                        </div>
                    );
                })
            ) : (
                <div>No rewards available</div>
            )}
            {error && <div className="text-error mt-2">{error}</div>}
        </ModalV2>
    );
};

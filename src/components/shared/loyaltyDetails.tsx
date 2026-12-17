import { useCart } from "../../context/cart-context";
import { useRegister } from "../../context/register-context";
import { useRestaurant } from "../../context/restaurant-context";
import { ELoyaltyType, IGET_RESTAURANT_LOYALTY } from "../../graphql/customQueries";
import { getDollarString, getLoyaltyPointsString, getLoyaltyRewards, getLoyaltyTierStatus } from "../../util/util";

import "./loyaltyDetails.scss";

export const LoyaltyDetails = () => {
    const { restaurant, menuCategories, menuProducts, loyaltyRewardPromotions, loyaltyRewardPromotionsLoading, loyaltyRewardPromotionsError } = useRestaurant();
    const { register } = useRegister();
    const { customerLoyaltyProgress } = useCart();

    const loyalties = restaurant?.loyalties?.items ?? [];

    const getEarnRules = (loyalty: IGET_RESTAURANT_LOYALTY) => {
        if (loyalty.type === ELoyaltyType.AMOUNT && loyalty.pointAmount > 0) {
            return [{ label: `Every ${getDollarString(loyalty.pointAmount)} spent`, points: 1 }];
        }

        if (loyalty.type === ELoyaltyType.CATEGORY) {
            return (loyalty.categories || [])
                .filter((category) => category && menuCategories[category.categoryId] && category.points > 0)
                .map((category) => ({ label: menuCategories[category.categoryId].name, points: category.points }));
        }

        if (loyalty.type === ELoyaltyType.PRODUCT) {
            return (loyalty.products || [])
                .filter((product) => product && menuProducts[product.productId] && product.points > 0)
                .map((product) => ({ label: menuProducts[product.productId].name, points: product.points }));
        }

        return [];
    };

    return (
        <div className="loyalty-details">
            {loyalties.map((loyalty) => {
                const progress = customerLoyaltyProgress[loyalty.id];
                const status = getLoyaltyTierStatus(loyalty, progress?.qualifyingPoints);
                const earnRules = getEarnRules(loyalty);
                const tiers = [...(loyalty.tiers || [])].sort((a, b) => a.threshold - b.threshold);
                const rewards = getLoyaltyRewards(loyalty, loyaltyRewardPromotions, register?.type).sort((a, b) => a.points - b.points);

                return (
                    <div key={loyalty.id} className="loyalty-programme p-2">
                        <div className="loyalty-programme-heading">
                            <div className="h2">{loyalty.name || "Rewards"}</div>
                            {progress && (
                                <div className="text-right">
                                    <div className="text-grey">Available points</div>
                                    <div className="h2 mt-1">{getLoyaltyPointsString(progress.points)}</div>
                                </div>
                            )}
                        </div>

                        <div className="loyalty-programme-section mt-2 pt-2">
                            <div className="h3 mb-1">How to earn points</div>
                            {earnRules.map((rule, index) => (
                                <div className="loyalty-detail-row pt-1 pb-1" key={index}>
                                    <div>{rule.label}</div>
                                    <div className="loyalty-detail-value text-right text-bold">{getLoyaltyPointsString(rule.points)}{loyalty.type !== ELoyaltyType.AMOUNT && " each"}</div>
                                </div>
                            ))}
                            {earnRules.length === 0 && <div className="text-grey">Earning points is currently unavailable.</div>}
                            {!!loyalty.pointsExpiryDays && <div className="text-grey mt-1">New points expire after {loyalty.pointsExpiryDays} days.</div>}
                        </div>

                        <div className="loyalty-programme-section loyalty-rewards-section mt-2 pt-2">
                            <div className="h3 mb-1">Rewards</div>
                            {loyaltyRewardPromotionsError ? (
                                <div className="text-grey">Unable to load rewards at the moment.</div>
                            ) : loyaltyRewardPromotionsLoading && rewards.length === 0 ? (
                                <div>Loading rewards...</div>
                            ) : rewards.length === 0 ? (
                                <div className="text-grey">No rewards currently available.</div>
                            ) : (
                                rewards.map(({ promotion, points, available }) => {
                                    const remaining = progress ? Math.max(0, points - progress.points) : null;
                                    return (
                                        <div className="loyalty-detail-row pt-1 pb-1" key={promotion.id}>
                                            <div>
                                                <div className="text-bold">{promotion.name}</div>
                                                {promotion.minSpend > 0 && <div className="text-grey mt-1">Minimum spend {getDollarString(promotion.minSpend)}</div>}
                                                {!available && <div className="text-grey mt-1">Currently unavailable</div>}
                                                {available && remaining !== null && (
                                                    <div className="text-grey mt-1">{remaining === 0 ? "Enough points to redeem" : `${remaining.toLocaleString()} more points to unlock`}</div>
                                                )}
                                            </div>
                                            <div className="loyalty-detail-value text-right text-bold">{getLoyaltyPointsString(points)}</div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {tiers.length > 0 && (
                            <div className="loyalty-programme-section loyalty-tiers-section mt-2 pt-2">
                                <div className="h3 mb-1">Loyalty tiers</div>
                                {status && (
                                    <div className="loyalty-tier-summary pb-2 mb-2">
                                        <div className="loyalty-programme-heading">
                                            <div>
                                                <div className="h3">{status.currentTier ? `${status.currentTier.name} tier` : "Earn points to reach your first tier"}</div>
                                                {status.currentTier && <div className="text-grey mt-1">{status.currentTier.bonusPercent}% extra points on eligible orders</div>}
                                            </div>
                                            <div className="text-right">
                                                <div className="h3">{progress?.qualifyingPoints?.toLocaleString()} points</div>
                                                <div className="text-grey mt-1">{loyalty.loyaltyGroupId ? "Group qualifying points" : "Qualifying points earned"}</div>
                                            </div>
                                        </div>
                                        <LoyaltyTierProgress status={status} />
                                        <div className="text-grey mt-1">{status.nextTier ? `${status.pointsToNextTier?.toLocaleString()} more qualifying points to ${status.nextTier.name}` : "You've reached the highest tier!"}</div>
                                    </div>
                                )}
                                <div className="loyalty-tiers">
                                    {tiers.map((tier) => (
                                        <div className="loyalty-tier pl-2" key={tier.threshold}>
                                            <div className="h3">{tier.name}</div>
                                            <div className="text-grey mt-1">{tier.threshold.toLocaleString()} points earned</div>
                                            <div className="text-bold mt-1">{tier.bonusPercent}% extra points</div>
                                        </div>
                                    ))}
                                </div>
                                <div className="text-grey mt-2">
                                    Points earned{loyalty.loyaltyGroupId ? " across the loyalty group" : ""}{loyalty.pointsExpiryDays ? ` in the last ${loyalty.pointsExpiryDays} days` : " over your lifetime"} count towards your tier. Tier bonuses apply from your next order.
                                </div>
                            </div>
                        )}
                    </div>
                );
            })}
            {loyalties.length > 1 && <div className="text-grey">If multiple programmes apply to an order, you'll earn points from the one with the highest base points.</div>}
        </div>
    );
};

export const LoyaltyTierProgress = (props: { status: NonNullable<ReturnType<typeof getLoyaltyTierStatus>> }) => {
    const { status } = props;
    if (status.milestones.length === 0) return null;

    return (
        <div className="loyalty-tier-progress mt-1">
            <div className="loyalty-progress-scale" style={{ minWidth: status.milestones.length * 56 }}>
                <div
                    className="loyalty-progress-track"
                    role="progressbar"
                    aria-label="Loyalty tier progress"
                    aria-valuenow={status.overallProgressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuetext={status.nextTier ? `${status.pointsToNextTier} qualifying points to ${status.nextTier.name}` : "Highest tier reached"}
                >
                    <div className="loyalty-progress-fill" style={{ width: `${status.overallProgressPercent}%` }} />
                </div>
                {status.milestones.map((tier) => (
                    <div
                        key={tier.threshold}
                        className={`loyalty-milestone ${tier.position === 0 ? "milestone-start" : tier.position === 100 ? "milestone-end" : ""}`}
                        style={{ left: `${tier.position}%` }}
                        title={`${tier.name}: ${tier.threshold.toLocaleString()} points`}
                    >
                        <div className="loyalty-milestone-tick" />
                        <div className="loyalty-milestone-label text-grey text-small mt-1">
                            <div>{tier.name}</div>
                            <div>{tier.threshold.toLocaleString()} pts</div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

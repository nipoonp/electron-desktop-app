import { useState, useEffect, createContext, useContext } from "react";
import { useLazyQuery } from "@apollo/client";

import { useUser } from "./user-context";
import {
    GET_LOYALTY_REWARD_PROMOTIONS,
    ILoyaltyRewardPromotion,
    IGET_RESTAURANT,
    IGET_RESTAURANT_CATEGORY,
    IGET_RESTAURANT_MODIFIER,
    IGET_RESTAURANT_MODIFIER_GROUP,
    IGET_RESTAURANT_PRODUCT,
    IGET_USER_RESTAURANT,
} from "../graphql/customQueries";
import { useGetRestaurantQuery } from "../hooks/useGetRestaurantQuery";
import { getCloudFrontDomainName } from "../private/aws-custom";
import { getBase64FromUrlImage, getThemePreviewRestaurantId } from "../util/util";

interface IMENU_CATEGORIES {
    [index: string]: IGET_RESTAURANT_CATEGORY;
}

interface IMENU_PRODUCTS {
    [index: string]: IGET_RESTAURANT_PRODUCT;
}

interface IMENU_MODIFIER_GROUPS {
    [index: string]: IGET_RESTAURANT_MODIFIER_GROUP;
}

interface IMENU_MODIFIERS {
    [index: string]: IGET_RESTAURANT_MODIFIER;
}

const initialLoyaltyRewards = {
    loyaltyRewardPromotions: {} as Record<string, ILoyaltyRewardPromotion>,
    loyaltyRewardPromotionsLoading: false,
    loyaltyRewardPromotionsError: false,
};

type ContextProps = {
    selectRestaurant: (id: string | null) => void;
    userRestaurants: IGET_USER_RESTAURANT[] | null;
    restaurant: IGET_RESTAURANT | null;
    setRestaurant: (restaurant: IGET_RESTAURANT) => void;
    restaurantProductImages: any;
    restaurantBase64Logo: string | null;
    menuCategories: IMENU_CATEGORIES;
    menuProducts: IMENU_PRODUCTS;
    menuModifierGroups: IMENU_MODIFIER_GROUPS;
    menuModifiers: IMENU_MODIFIERS;
    isLoading: boolean;
    isError: boolean;
} & typeof initialLoyaltyRewards;

const RestaurantContext = createContext<ContextProps>({
    selectRestaurant: (id: string | null) => {},
    userRestaurants: null,
    restaurant: null,
    setRestaurant: () => {},
    restaurantProductImages: {},
    restaurantBase64Logo: null,
    menuCategories: {},
    menuProducts: {},
    menuModifierGroups: {},
    menuModifiers: {},
    ...initialLoyaltyRewards,
    isLoading: true,
    isError: false,
});

const C = (props: {
    restaurantId: string;
    userRestaurants: IGET_USER_RESTAURANT[] | null;
    selectRestaurant: (id: string | null) => void;
    children: React.ReactNode;
}) => {
    const [restaurant, setRestaurant] = useState<IGET_RESTAURANT | null>(null);
    const [restaurantBase64Logo, setRestaurantBase64Logo] = useState<string | null>(null);
    const [menuCategories, setMenuCategories] = useState<IMENU_CATEGORIES>({});
    const [menuProducts, setMenuProducts] = useState<IMENU_PRODUCTS>({});
    const [menuModifierGroups, setMenuModifierGroups] = useState<IMENU_MODIFIER_GROUPS>({});
    const [menuModifiers, setMenuModifiers] = useState<IMENU_MODIFIERS>({});
    const [loyaltyRewards, setLoyaltyRewards] = useState(initialLoyaltyRewards);
    const [fetchLoyaltyRewardPromotions] = useLazyQuery(GET_LOYALTY_REWARD_PROMOTIONS, { fetchPolicy: "network-only" });
    const [restaurantLoading, setRestaurantLoading] = useState<boolean>(false);
    const [restaurantError, setRestaurantError] = useState<boolean>(false);
    const { data: getRestaurantData, error: getRestaurantError, loading: getRestaurantLoading } = useGetRestaurantQuery(props.restaurantId);
    const restaurantProductImages = {};
    const rewardProgrammes = restaurant?.id === props.restaurantId && restaurant.enableLoyalty ? restaurant.loyalties?.items ?? [] : [];
    const rewardPromotionIds = JSON.stringify(
        Array.from(new Set(rewardProgrammes.flatMap((loyalty) => (loyalty.rewards || []).map((reward) => reward?.promotionId).filter(Boolean)))).sort(),
    );

    useEffect(() => {
        const ids: string[] = JSON.parse(rewardPromotionIds);
        if (ids.length === 0) {
            setLoyaltyRewards(initialLoyaltyRewards);
            return;
        }

        let active = true;
        setLoyaltyRewards({ ...initialLoyaltyRewards, loyaltyRewardPromotionsLoading: true });
        const filter = { or: ids.map((id) => ({ id: { eq: id } })) };

        const loadRewards = async () => {
            const promotions: Record<string, ILoyaltyRewardPromotion> = {};
            let nextToken: string | null = null;
            try {
                do {
                    const { data, error } = await fetchLoyaltyRewardPromotions({
                        variables: { restaurantId: props.restaurantId, filter, nextToken },
                    });
                    if (error) throw error;
                    const page = data?.getRestaurant?.promotions;
                    (page?.items || []).forEach((promotion: ILoyaltyRewardPromotion) => {
                        if (promotion) promotions[promotion.id] = promotion;
                    });
                    nextToken = page?.nextToken ?? null;
                } while (active && nextToken);
                if (active) setLoyaltyRewards({ ...initialLoyaltyRewards, loyaltyRewardPromotions: promotions });
            } catch (error) {
                if (active) {
                    console.error("Error fetching loyalty rewards:", error);
                    setLoyaltyRewards({ ...initialLoyaltyRewards, loyaltyRewardPromotionsError: true });
                }
            }
        };

        loadRewards();
        return () => {
            active = false;
        };
    }, [props.restaurantId, rewardPromotionIds, fetchLoyaltyRewardPromotions]);

    useEffect(() => {
        setRestaurant(getRestaurantData);
        setRestaurantLoading(getRestaurantLoading);
        setRestaurantError(getRestaurantError ? true : false);

        if (getRestaurantData && getRestaurantData.receiptLogo) {
            //Don't need to do await here. We do not need the base64 logo here instantly.
            getBase64FromUrlImage(
                `${getCloudFrontDomainName()}/protected/${getRestaurantData.receiptLogo.identityPoolId}/${getRestaurantData.receiptLogo.key}`,
                250,
                "image/png",
            )
                .then((base64Logo) => setRestaurantBase64Logo(base64Logo))
                .catch((e) => console.error("Error getting logo base64", e));
        } else {
            setRestaurantBase64Logo(null);
        }

        const categories: IMENU_CATEGORIES = {};
        const products: IMENU_PRODUCTS = {};
        const modifierGroups: IMENU_MODIFIER_GROUPS = {};
        const modifiers: IMENU_MODIFIERS = {};

        const processProduct = (product) => {
            if (!products[product.id]) products[product.id] = product;

            if (!product.modifierGroups) return;
            product.modifierGroups.items.forEach((pmgLink) => {
                const modifierGroup = pmgLink.modifierGroup;

                if (!modifierGroups[modifierGroup.id]) modifierGroups[modifierGroup.id] = modifierGroup;

                if (!modifierGroup.modifiers) return;
                modifierGroup.modifiers.items.forEach((mgmLink) => {
                    const modifier = mgmLink.modifier;

                    if (!modifiers[modifier.id]) modifiers[modifier.id] = modifier;

                    if (modifier.productModifier) processProduct(modifier.productModifier);
                });
            });
        };

        if (getRestaurantData) {
            getRestaurantData.categories.items.forEach((category) => {
                if (!categories[category.id]) categories[category.id] = category;

                if (!category.products) return;
                category.products.items.forEach((cpLink) => {
                    processProduct(cpLink.product);
                });
            });

            setMenuCategories(categories);
            setMenuProducts(products);
            setMenuModifierGroups(modifierGroups);
            setMenuModifiers(modifiers);
        }
    }, [getRestaurantData, getRestaurantLoading, getRestaurantError]);

    const _setRestaurant = (newRestaurant: IGET_RESTAURANT | null) => {
        setRestaurant(newRestaurant);
    };

    return (
        <RestaurantContext.Provider
            value={{
                selectRestaurant: props.selectRestaurant,
                userRestaurants: props.userRestaurants,
                restaurant: restaurant,
                setRestaurant: _setRestaurant,
                restaurantProductImages: restaurantProductImages,
                restaurantBase64Logo: restaurantBase64Logo,
                menuCategories: menuCategories,
                menuProducts: menuProducts,
                menuModifierGroups: menuModifierGroups,
                menuModifiers: menuModifiers,
                ...loyaltyRewards,
                isLoading: restaurantLoading,
                isError: restaurantError,
            }}
            children={
                <>
                    {props.children}
                    {restaurant && restaurant.customStyleSheet && (
                        <link
                            rel="stylesheet"
                            type="text/css"
                            data-custom-style-sheet="restaurant"
                            href={`${getCloudFrontDomainName()}/protected/${restaurant.customStyleSheet.identityPoolId}/${restaurant.customStyleSheet.key}`}
                        />
                    )}
                </>
            }
        />
    );
};

const RestaurantProvider = (props: { children: React.ReactNode }) => {
    const [userRestaurants, setUserRestaurants] = useState<IGET_USER_RESTAURANT[] | null>(null);
    const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);

    const { user } = useUser();

    useEffect(() => {
        if (!user) {
            setUserRestaurants(null);
            return;
        } else {
            if (!user) return;

            const userOwnRestaurants: IGET_USER_RESTAURANT[] = user.restaurants.items || [];
            const useManagerRestaurants: IGET_USER_RESTAURANT[] = user.userRestaurants.items.map((ur) => ur.restaurant);

            setUserRestaurants([...userOwnRestaurants, ...useManagerRestaurants]);
        }
    }, [user]);

    useEffect(() => {
        const storedSelectedRestaurantId = localStorage.getItem("selectedRestaurantId");
        selectRestaurant(storedSelectedRestaurantId);
    }, [userRestaurants]);

    const selectRestaurant = (id: string | null) => {
        if (!id) {
            setSelectedRestaurantId(null);
            localStorage.removeItem("selectedRestaurantId");
        }

        userRestaurants &&
            userRestaurants.forEach((userRestaurant) => {
                if (userRestaurant.id == id) {
                    setSelectedRestaurantId(id);
                    localStorage.setItem("selectedRestaurantId", id);
                }
            });
    };

    //In theme preview mode the restaurant comes from the url instead of the logged in user's restaurant list.
    const themePreviewRestaurantId = getThemePreviewRestaurantId();

    if (themePreviewRestaurantId) {
        return <C restaurantId={themePreviewRestaurantId} userRestaurants={null} selectRestaurant={() => {}} {...props} />;
    }

    if (selectedRestaurantId) {
        return <C restaurantId={selectedRestaurantId} userRestaurants={userRestaurants} selectRestaurant={selectRestaurant} {...props} />;
    } else {
        return (
            <RestaurantContext.Provider
                value={{
                    selectRestaurant: selectRestaurant,
                    userRestaurants: userRestaurants,
                    restaurant: null,
                    setRestaurant: () => {},
                    restaurantProductImages: [],
                    restaurantBase64Logo: null,
                    menuCategories: {},
                    menuProducts: {},
                    menuModifierGroups: {},
                    menuModifiers: {},
                    ...initialLoyaltyRewards,
                    isLoading: false,
                    isError: false,
                }}
                children={props.children}
            />
        );
    }
};

const useRestaurant = () => {
    const context = useContext(RestaurantContext);
    if (context === undefined) {
        throw new Error(`useRestaurant must be used within a RestaurantProvider`);
    }
    return context;
};

export { RestaurantProvider, useRestaurant };

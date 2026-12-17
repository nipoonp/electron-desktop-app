import { useLocation, useNavigate } from "react-router";
import { useState } from "react";
import axios from "axios";
import { Button } from "../../tabin/components/button";
import { Input } from "../../tabin/components/input";
import { useRestaurant } from "../../context/restaurant-context";
import { useCart } from "../../context/cart-context";
import { IGET_RESTAURANT_LOYALTY } from "../../graphql/customQueries";
import "./loyalty.scss";
import { checkoutPath, restaurantPath } from "../main";
import { toast } from "../../tabin/components/toast";
import * as yup from "yup";
import { getGetLoyaltyPointsEndpoint } from "../../private/aws-custom";
import { ICustomerLoyaltyProgress, ILoyaltyHistoryEntry } from "../../model/model";
import { getLoyaltyQualifyingPoints } from "../../util/util";
import { LoyaltyDetails } from "../shared/loyaltyDetails";

interface IGetLoyaltyPointsResponse {
    totalPoints: number;
    loyaltyUserId: string | null;
    firstName: string | null;
    email: string | null;
    phoneNumber: string | null;
    loyaltyHistory?: ILoyaltyHistoryEntry[];
}

type ILoyaltyCustomer = IGetLoyaltyPointsResponse & { progress: ICustomerLoyaltyProgress };

interface ILoyaltyFormProps {
    onBack: () => void;
    onContinue: (customer: ILoyaltyCustomer) => void;
}

const fetchLoyaltyPoints = async (params: {
    loyalties: IGET_RESTAURANT_LOYALTY[];
    email?: string | null;
    phoneNumber?: string | null;
}): Promise<ILoyaltyCustomer> => {
    const groups = Array.from(new Set(params.loyalties.map((loyalty) => loyalty.loyaltyGroupId || null)));
    const primaryGroup = groups[0] ?? null;
    const loadGroup = async (groupId: string | null): Promise<IGetLoyaltyPointsResponse> => {
        const includeLoyaltyHistory = params.loyalties.some((loyalty) => (loyalty.loyaltyGroupId || null) === groupId && loyalty.tiers?.length);
        const response = await axios.get(getGetLoyaltyPointsEndpoint(), {
            params: {
                loyaltyGroupId: groupId || undefined,
                email: params.email || undefined,
                phoneNumber: params.phoneNumber || undefined,
                includeLoyaltyHistory: includeLoyaltyHistory || undefined,
            },
        });
        return response.data;
    };

    const primary = await loadGroup(primaryGroup);
    const progress: ICustomerLoyaltyProgress = {};
    if (!primary.loyaltyUserId) return { ...primary, progress };

    const groupResults = new Map([[primaryGroup, primary]]);
    await Promise.all(groups.slice(1).map(async (groupId) => {
        try {
            const result = await loadGroup(groupId);
            if (result.loyaltyUserId === primary.loyaltyUserId) groupResults.set(groupId, result);
        } catch (error) {
            console.error("Error fetching loyalty programme:", error);
        }
    }));
    for (const loyalty of params.loyalties) {
        const result = groupResults.get(loyalty.loyaltyGroupId || null);
        if (!result) continue;
        progress[loyalty.id] = {
            points: result.totalPoints,
            qualifyingPoints: result.loyaltyHistory ? getLoyaltyQualifyingPoints(loyalty, result.loyaltyHistory) : undefined,
        };
    }
    return { ...primary, progress };
};

enum LoyaltyPageState {
    Index,
    Login,
    JoinNow,
}

const nameSchema = yup.string().required("Name is required");
const emailSchema = yup.string().email("Please enter a valid email address").required("Email is required");
const mobileNumberSchema = yup
    .string()
    .matches(/^(0(2\d{7,9}|4\d{8}))$/, "Please enter a valid NZ (e.g., 0212345678) or AU (e.g., 0412345678) mobile number")
    .required("Mobile number is required");

export default () => {
    const { restaurant } = useRestaurant();
    const { setCustomerLoyaltyPoints, setCustomerInformation } = useCart();
    const navigate = useNavigate();
    const location = useLocation();
    const [state, setState] = useState<LoyaltyPageState>(LoyaltyPageState.Index);

    if (!restaurant) return <div>This user has not selected any restaurant</div>;

    const returnPath = location.state?.returnTo === checkoutPath ? checkoutPath : `${restaurantPath}/${restaurant.id}`;
    const onBack = () => setState(LoyaltyPageState.Index);
    const onContinue = (customer: ILoyaltyCustomer) => {
        setCustomerLoyaltyPoints(customer.totalPoints, customer.progress);
        setCustomerInformation({
            firstName: customer.firstName || "",
            email: customer.email || "",
            phoneNumber: customer.phoneNumber || "",
            signatureBase64: "",
            customFields: [],
        });
        navigate(returnPath);
    };

    return (
        <div className="loyalty-wrapper p-3">
            <div className="loyalty-overview">
                <div className="h1 mb-2">Earn points and enjoy rewards!</div>
                <LoyaltyDetails />
            </div>
            <div className="loyalty-form p-3">
                {state === LoyaltyPageState.Index && (
                    <LoyaltyIndex
                        onLogin={() => setState(LoyaltyPageState.Login)}
                        onJoinNow={() => setState(LoyaltyPageState.JoinNow)}
                        onSkip={() => navigate(returnPath)}
                    />
                )}
                {state === LoyaltyPageState.Login && <LoyaltyLogin onBack={onBack} onContinue={onContinue} />}
                {state === LoyaltyPageState.JoinNow && <LoyaltyJoinNow onBack={onBack} onContinue={onContinue} />}
            </div>
        </div>
    );
};

const LoyaltyIndex = (props: { onLogin: () => void; onJoinNow: () => void; onSkip: () => void }) => (
    <>
        <div className="h2 mb-3 text-center">Join our rewards programme</div>
        <Button className="loyalty-button mb-2 large" onClick={props.onLogin}>
            Login
        </Button>
        <Button className="loyalty-button mb-2 large" onClick={props.onJoinNow}>
            Join Now
        </Button>
        <Button className="loyalty-button large" onClick={props.onSkip}>
            Skip
        </Button>
    </>
);

const LoyaltyLogin = (props: ILoyaltyFormProps) => {
    const { restaurant } = useRestaurant();
    const [rewardsIdentifier, setRewardsIdentifier] = useState("");
    const [rewardsIdentifierError, setRewardsIdentifierError] = useState("");
    const [loading, setLoading] = useState(false);

    if (!restaurant) return <div>Restaurant not found</div>;

    const onChangeRewardsIdentifier = (event: React.ChangeEvent<HTMLInputElement>) => setRewardsIdentifier(event.target.value.toLocaleLowerCase());

    const onLogin = async () => {
        if (loading) return;
        if (!rewardsIdentifier) {
            setRewardsIdentifierError("Required");
            return;
        }

        setLoading(true);
        try {
            // The identifier can be either an email or a mobile number; the endpoint searches both.
            const result = await fetchLoyaltyPoints({
                loyalties: restaurant.loyalties.items,
                email: rewardsIdentifier,
                phoneNumber: rewardsIdentifier,
            });

            if (result.loyaltyUserId) {
                props.onContinue(result);
            } else {
                setRewardsIdentifierError("Could not find a loyalty user with that email or mobile number.");
            }
        } catch (error) {
            console.error("Error fetching loyalty points:", error);
            setRewardsIdentifierError("Something went wrong. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <div className="h2 mb-3 text-center">Login to rewards</div>
            <div className="mb-3">
                <Input
                    label="Mobile number or email"
                    name="Rewards Identifier"
                    placeholder="02123456789 or name@email.com"
                    value={rewardsIdentifier}
                    onChange={onChangeRewardsIdentifier}
                    error={rewardsIdentifierError}
                    disabled={loading}
                />
            </div>
            <Button className="loyalty-button mb-2 large" onClick={onLogin} disabled={loading} loading={loading}>
                Login
            </Button>
            <Button className="loyalty-button large" onClick={props.onBack} disabled={loading}>
                Back
            </Button>
        </>
    );
};

const LoyaltyJoinNow = (props: ILoyaltyFormProps) => {
    const { restaurant } = useRestaurant();

    const [firstName, setFirstName] = useState("");
    const [email, setEmail] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");

    const [firstNameError, setFirstNameError] = useState("");
    const [emailError, setEmailError] = useState("");
    const [phoneNumberError, setPhoneNumberError] = useState("");
    const [loading, setLoading] = useState(false);

    if (!restaurant) return <div>Restaurant not found</div>;

    const onChangeFirstName = (e: React.ChangeEvent<HTMLInputElement>) => {
        setFirstName(e.target.value);
        setFirstNameError("");
    };

    const onChangeEmail = (e: React.ChangeEvent<HTMLInputElement>) => {
        setEmail(e.target.value.toLowerCase());
        setEmailError("");
    };

    const onChangePhoneNumber = (e: React.ChangeEvent<HTMLInputElement>) => {
        setPhoneNumber(e.target.value);
        setPhoneNumberError("");
    };

    const onJoinNow = async () => {
        if (loading) return;
        setLoading(true);
        try {
            // Only look the customer up if they've entered something to search by.
            if (email || phoneNumber) {
                const result = await fetchLoyaltyPoints({
                    loyalties: restaurant.loyalties.items,
                    email: email || null,
                    phoneNumber: phoneNumber || null,
                });

                if (result.loyaltyUserId) {
                    props.onContinue(result);
                    toast.success("Loyalty user already exists.");
                    return;
                }
            }

            // No existing loyalty user — validate the form and continue as a new customer.
            let invalid = false;

            try {
                await nameSchema.validate(firstName);
                setFirstNameError("");
            } catch (e) {
                setFirstNameError(e.errors[0]);
                invalid = true;
            }

            try {
                await emailSchema.validate(email);
                setEmailError("");
            } catch (e) {
                setEmailError(e.errors[0]);
                invalid = true;
            }

            try {
                await mobileNumberSchema.validate(phoneNumber);
                setPhoneNumberError("");
            } catch (e) {
                setPhoneNumberError(e.errors[0]);
                invalid = true;
            }

            if (!invalid) {
                const progress: ICustomerLoyaltyProgress = {};
                restaurant.loyalties.items.forEach((loyalty) => {
                    progress[loyalty.id] = { points: 0, qualifyingPoints: 0 };
                });
                props.onContinue({ totalPoints: 0, loyaltyUserId: null, firstName, email, phoneNumber, progress });
            }
        } catch (error) {
            console.error("Error fetching loyalty points:", error);
            toast.error("Something went wrong. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <div className="h2 mb-3 text-center">Enter your details</div>
            <div className="mb-2">
                <Input
                    type="firstName"
                    label="Name"
                    placeholder="First name"
                    autoFocus={true}
                    onChange={onChangeFirstName}
                    value={firstName}
                    error={firstNameError ? "Required" : ""}
                    disabled={loading}
                />
            </div>
            <div className="mb-2">
                <Input type="email" label="Email" placeholder="name@email.com" onChange={onChangeEmail} value={email} error={emailError} disabled={loading} />
            </div>
            <div className="mb-3">
                <Input type="number" label="Mobile number" placeholder="0212345678" onChange={onChangePhoneNumber} value={phoneNumber} error={phoneNumberError} disabled={loading} />
            </div>
            <Button className="loyalty-button mb-2 large" onClick={onJoinNow} disabled={loading} loading={loading}>
                Join Now
            </Button>
            <Button className="loyalty-button large" onClick={props.onBack} disabled={loading}>
                Back
            </Button>
        </>
    );
};

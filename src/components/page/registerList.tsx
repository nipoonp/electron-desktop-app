import { Fragment, useState } from "react";
import { toast } from "../../tabin/components/toast";
import { useAuth } from "../../context/auth-context";
import { useRegister } from "../../context/register-context";
import { useNavigate } from "react-router-dom";
import { beginOrderPath, logoutPath } from "../main";
import { useRestaurant } from "../../context/restaurant-context";
import { ERegisterType } from "../../graphql/customQueries";
import { FullScreenSpinner } from "../../tabin/components/fullScreenSpinner";
import { Button } from "../../tabin/components/button";
import { PageWrapper } from "../../tabin/components/pageWrapper";

import "./registerList.scss";

export default () => {
    const navigate = useNavigate();
    const { isSales, isSupport } = useAuth();
    const isTabinUser = isSales || isSupport;
    const { restaurant } = useRestaurant();
    const { register, connectRegister, disconnectRegister } = useRegister();
    const [showFullScreenSpinner, setShowFullScreenSpinner] = useState(false);

    if (!restaurant) return <div>This user has not selected any restaurant.</div>;

    const onConnect = async (key: string) => {
        try {
            setShowFullScreenSpinner(true);

            await connectRegister(key);

            setShowFullScreenSpinner(false);
            navigate(beginOrderPath, { replace: true });
        } catch (e) {
            setShowFullScreenSpinner(false);
            toast.error(e);
        }
    };

    const onDisconnect = async (key: string) => {
        try {
            setShowFullScreenSpinner(true);

            await disconnectRegister(key);
        } catch (e) {
            toast.error(e);
        } finally {
            setShowFullScreenSpinner(false);
        }
    };

    return (
        <>
            <PageWrapper>
                {showFullScreenSpinner && <FullScreenSpinner show={true} />}
                <div className="register-list">
                    <div className="h2 mb-6">Select a register to use{isTabinUser && " (logged in as Tabin user)"}</div>
                    {restaurant.registers.items
                        .filter((reg) => reg.type === ERegisterType.POS || reg.type === ERegisterType.KIOSK)
                        .map((reg, index) => {
                            const unavailable = !isTabinUser && reg.active;

                            return (
                                <Fragment key={reg.id}>
                                    {index !== 0 && <div className="separator-4" />}
                                    <div className="register-list-item">
                                        <div>{reg.name}</div>
                                        {register?.id === reg.id ? (
                                            <Button onClick={() => onDisconnect(reg.id)}>Disconnect</Button>
                                        ) : (
                                            <Button disabled={unavailable} onClick={() => onConnect(reg.id)}>
                                                {unavailable ? "Unavailable" : "Use"}
                                            </Button>
                                        )}
                                    </div>
                                </Fragment>
                            );
                        })}
                    <div className="mt-2">
                        <Button onClick={() => navigate(logoutPath)}>Log Out</Button>
                    </div>
                </div>
            </PageWrapper>
        </>
    );
};

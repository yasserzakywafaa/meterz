import { User, UserSubscription } from "src/shared/types/user";
import axios, { AxiosResponse } from "axios";

import APP_CONSTANTS from "src/application/shared/app_constants";
import { DashboardProfileStore } from "./store";
import END_POINTS from "src/application/shared/endpoints";
import { Notify } from "src/components/shared/Notification/Notification";
import { useApplicationContext } from "src/application/store/Provider";
import i18n from "src/i18n/init";

export interface DashboardProfileManager {
  handleIsFetching: (isFetching: boolean) => void;
  handleUpdateUserInfo: (userInfoToUpdate: Partial<User>) => Promise<void>;
  handleGetSubscriptionDetails: () => Promise<UserSubscription | undefined>;
  handleCancelSubscription: () => Promise<void>;
  handleDeleteAccount: (confirmationPhrase: string) => Promise<boolean>;
}

export const useDashboardProfileManager = (
  store: DashboardProfileStore,
): DashboardProfileManager => {
  const {
    store: {
      state: { auth },
    },
    manager: { handleSetAuthInfo, handleFetchUserInfo },
  } = useApplicationContext();

  const handleIsFetching = (isFetching: boolean): void => {
    store.setIsFetching(isFetching);
  };

  const handleUpdateUserInfo = async (userInfoToUpdate: Partial<User>) => {
    if (!auth.user) return;

    try {
      const updatedUser: AxiosResponse<User, any> = await axios.post(
        END_POINTS.AUTH.UPDATE_USER_INFO,
        {
          userId: auth.user._id,
          userInfoToUpdate,
          withCredentials: true,
        },
        {
          withCredentials: true,
        },
      );

      handleSetAuthInfo({
        isAuthenticated: true,
        user: updatedUser.data,
      });

      handleIsFetching(false);
    } catch (error) {
      console.error("Error:", error);
    } finally {
      handleIsFetching(false);
    }
  };

  const handleGetSubscriptionDetails = async (): Promise<
    UserSubscription | undefined
  > => {
    if (!auth.user) return;

    try {
      handleIsFetching(true);
      const response: AxiosResponse<UserSubscription> = await axios.get(
        END_POINTS.PAYMENTS.GET_SUBSCRIPTION_DETAILS,
        {
          params: {
            subscriptionId: auth.user.subscription.id,
          },
        },
      );

      store.setSubscriptionDetails(response.data);
    } catch (error) {
      console.error("Error:", error);
    } finally {
      handleIsFetching(false);
    }

    return;
  };

  const handleCancelSubscription = async () => {
    try {
      handleIsFetching(true);

      await axios.post(
        END_POINTS.PAYMENTS.CANCEL_SUBSCRIPTION,
        {
          userId: auth.user?._id,
          subscriptionId: auth.user?.subscription.id,
          userProjectCount: auth.user?.projectsCount,
        },
        {
          withCredentials: true,
        },
      );
    } catch (error) {
      console.error("Error:", error);
    } finally {
      if (auth.user) {
        const fetchedUser = await handleFetchUserInfo(auth.user._id);
        handleSetAuthInfo({
          isAuthenticated: true,
          user: fetchedUser,
        });
        localStorage.setItem(
          APP_CONSTANTS.LOCAL_STORAGE.USER,
          JSON.stringify(fetchedUser),
        );
      }

      Notify({
        type: "success",
        content: i18n.t("dashboard:toasts.subscriptionCanceled"),
      });

      handleIsFetching(false);
    }
  };

  const handleDeleteAccount = async (
    confirmationPhrase: string,
  ): Promise<boolean> => {
    if (!auth.user) return false;

    try {
      store.setIsDeletingAccount(true);

      await axios.delete(END_POINTS.AUTH.DELETE_ACCOUNT, {
        data: { confirmationPhrase },
        withCredentials: true,
      });

      const { USER, AUTHENTICATED } = APP_CONSTANTS.LOCAL_STORAGE;
      localStorage.removeItem(USER);
      localStorage.removeItem(AUTHENTICATED);

      handleSetAuthInfo({
        isAuthenticated: false,
        user: null,
      });

      Notify({
        type: "success",
        content: i18n.t("dashboard:toasts.accountDeleted"),
      });

      return true;
    } catch (error: any) {
      console.error("Error:", error);
      const message =
        error?.response?.data?.message ?? "Failed to delete account";
      Notify({
        type: "error",
        content: message,
      });
      return false;
    } finally {
      store.setIsDeletingAccount(false);
    }
  };

  return {
    handleIsFetching,
    handleUpdateUserInfo,
    handleGetSubscriptionDetails,
    handleCancelSubscription,
    handleDeleteAccount,
  };
};

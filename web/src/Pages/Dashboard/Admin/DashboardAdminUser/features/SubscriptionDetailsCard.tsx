import {
  Box,
  Card,
  CardContent,
  Checkbox,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  SelectChangeEvent,
  TextField,
  Typography,
} from "@mui/material";
import { SubscriptionPlanEnum, User } from "src/shared/types/user";

import { CreditCard as CreditCardIcon } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import {
  formatLocalizedDateTime,
  localeFromLanguage,
} from "@yasserzakywafaa/client-core";

interface SubscriptionDetailsCardProps {
  user: User | null;
  subscriptionType: string;
  maxProjectsAllowed: number;
  paymentStatus: string;
  apiAccessAllowed: boolean;
  onSubscriptionTypeChange: (type: string) => void;
  onMaxProjectsAllowedChange: (maxProjectsAllowed: number) => void;
  onPaymentStatusChange: (paymentStatus: string) => void;
  onApiAccessAllowedChange: (apiAccessAllowed: boolean) => void;
}

const SubscriptionDetailsCard = ({
  user,
  subscriptionType,
  maxProjectsAllowed,
  paymentStatus,
  apiAccessAllowed,
  onSubscriptionTypeChange,
  onMaxProjectsAllowedChange,
  onPaymentStatusChange,
  onApiAccessAllowedChange,
}: SubscriptionDetailsCardProps) => {
  const { t, i18n } = useTranslation("dashboard");
  const locale = localeFromLanguage(i18n.language);

  if (!user || !user.subscription) {
    return null;
  }

  const subscription = user.subscription;

  const handleTypeChange = (event: SelectChangeEvent) => {
    onSubscriptionTypeChange(event.target.value);
  };

  const handleMaxProjectsChange = (value: number) => {
    onMaxProjectsAllowedChange(Math.max(0, value));
  };

  const handlePaymentStatusChange = (event: SelectChangeEvent) => {
    onPaymentStatusChange(event.target.value);
  };

  return (
    <Card>
      <CardContent>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            mb: 2
          }}>
          <CreditCardIcon color="primary" sx={{ mr: 1 }} />
          <Typography variant="h6">{t("admin.user.subscriptionDetails")}</Typography>
        </Box>

        <Grid container spacing={2}>
          <Grid container size={{ xs: 12 }} sx={{
            gap: 2
          }}>
            <Grid size={{ xs: 6, sm: 2 }}>
              <Typography variant="body2">{t("admin.user.subscriptionId")}</Typography>
            </Grid>
            <Grid size="auto">
              <Typography variant="body2" sx={{
                fontWeight: "bold"
              }}>
                {subscription.id || t("admin.user.notAvailable")}
              </Typography>
            </Grid>
          </Grid>

          <Grid container size={{ xs: 12 }} sx={{
            gap: 2
          }}>
            <Grid size={{ xs: 6, sm: 2 }}>
              <Typography variant="body2">{t("admin.user.startDate")}</Typography>
            </Grid>
            <Grid size="auto">
              <Typography variant="body2" sx={{
                fontWeight: "bold"
              }}>
                {formatLocalizedDateTime(subscription.startDate, locale)}
              </Typography>
            </Grid>
          </Grid>

          <Grid container size={{ xs: 12 }} sx={{
            gap: 2
          }}>
            <Grid size={{ xs: 6, sm: 2 }}>
              <Typography variant="body2">{t("admin.user.endDate")}</Typography>
            </Grid>
            <Grid size="auto">
              <Typography variant="body2" sx={{
                fontWeight: "bold"
              }}>
                {formatLocalizedDateTime(subscription.endDate, locale)}
              </Typography>
            </Grid>
          </Grid>

          <Divider sx={{ my: 2, width: "50%" }} />

          <Grid
            container
            size={{ xs: 12 }}
            sx={{
              gap: 2,
              alignItems: "center"
            }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth>
                <InputLabel id="subscription-type-label">{t("admin.user.type")}</InputLabel>
                <Select
                  labelId="subscription-type-label"
                  id="subscription-type-select"
                  value={subscriptionType}
                  label={t("admin.user.type")}
                  onChange={handleTypeChange}
                >
                  {Object.values(SubscriptionPlanEnum).map((type) => (
                    <MenuItem key={type} value={type}>
                      {type}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Grid
            container
            size={{ xs: 12 }}
            sx={{
              gap: 2,
              alignItems: "center"
            }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                type="number"
                label={t("admin.user.maxProjectsAllowed")}
                value={maxProjectsAllowed}
                onChange={(e) => {
                  const value = parseInt(e.target.value) || 0;
                  handleMaxProjectsChange(value);
                }}
                slotProps={{ htmlInput: { min: 0 } }}
                fullWidth
              />
            </Grid>
          </Grid>

          <Grid
            container
            size={{ xs: 12 }}
            sx={{
              gap: 2,
              alignItems: "center"
            }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth>
                <InputLabel id="payment-status-label">
                  {t("admin.user.paymentStatus")}
                </InputLabel>
                <Select
                  labelId="payment-status-label"
                  id="payment-status-select"
                  value={paymentStatus}
                  label={t("admin.user.paymentStatus")}
                  onChange={handlePaymentStatusChange}
                >
                  <MenuItem value="paid">{t("admin.user.paymentPaid")}</MenuItem>
                  <MenuItem value="unpaid">{t("admin.user.paymentUnpaid")}</MenuItem>
                  <MenuItem value="no_payment_required">
                    {t("admin.user.paymentNotRequired")}
                  </MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Divider sx={{ my: 2, width: "50%" }} />

          <Grid container size={{ xs: 12 }} sx={{
            gap: 2
          }}>
            <Grid size={{ xs: 6, sm: 2 }}>
              <Typography variant="body2">{t("admin.user.price")}</Typography>
            </Grid>
            <Grid size="auto">
              <Typography variant="body2" sx={{
                fontWeight: "bold"
              }}>
                {subscription.price
                  ? `${
                      (subscription.price as any)?.unit_amount
                        ? (subscription.price as any).unit_amount / 100
                        : t("admin.user.notAvailable")
                    } ${(subscription.price as any)?.currency || ""}`
                  : t("admin.user.notAvailable")}
              </Typography>
            </Grid>
          </Grid>

          {subscription.api && (
            <>
              <Grid container size={{ xs: 12 }} sx={{
                alignItems: "center"
              }}>
                <Grid size={{ xs: 6, sm: 2 }}>
                  <Typography variant="body2">{t("admin.user.apiAccess")}</Typography>
                </Grid>
                <Grid size="auto">
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={apiAccessAllowed}
                        onChange={(e) =>
                          onApiAccessAllowedChange(e.target.checked)
                        }
                      />
                    }
                    label={t("admin.user.allowed")}
                  />
                </Grid>
              </Grid>

              {subscription.api.apiKey && (
                <Grid container size={{ xs: 12 }} sx={{
                  overflow: "auto"
                }}>
                  <Grid size={{ xs: 6, sm: 2 }}>
                    <Typography variant="body2">{t("admin.user.apiKey")}</Typography>
                  </Grid>
                  <Grid size="auto">
                    <Typography component="code">
                      {subscription.api.apiKey}
                    </Typography>
                  </Grid>
                </Grid>
              )}
            </>
          )}
        </Grid>
      </CardContent>
    </Card>
  );
};

export default SubscriptionDetailsCard;

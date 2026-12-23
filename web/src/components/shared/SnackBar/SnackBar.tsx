import { Card, CardContent, Snackbar } from "@mui/material";

export interface SnackBarComponentProps {
  isVisible: boolean;
  autoHideDuration?: number | null;
  style?: React.CSSProperties;
  cardStyle?: React.CSSProperties;
  cardContentStyle?: React.CSSProperties;
  cardContentText: string;
  onClose?: () => void;
}

const SnackBarComponent = (props: SnackBarComponentProps) => {
  const {
    style,
    autoHideDuration = 2000,
    isVisible,
    cardStyle,
    cardContentStyle,
    cardContentText,
    onClose,
  } = props;

  const handleOnSnackBarClose = () => {
    onClose?.();
  };

  return (
    <Snackbar
      open={isVisible}
      autoHideDuration={autoHideDuration}
      sx={{
        ...style,
        bottom: "48px",
        left: "24px",
        fontSize: "0.75rem",
      }}
      onClick={handleOnSnackBarClose}
      onClose={handleOnSnackBarClose}
    >
      <Card
        sx={(theme) => ({
          ...cardStyle,
          backgroundColor: theme.vars.palette.background.paper,
          color: theme.vars.palette.text.primary,
          ...theme.applyStyles("light", {
            color: theme.vars.palette.primary.main,
          }),
        })}
      >
        <CardContent sx={{ ...cardContentStyle, p: "0.75rem !important" }}>
          {cardContentText}
        </CardContent>
      </Card>
    </Snackbar>
  );
};

export default SnackBarComponent;

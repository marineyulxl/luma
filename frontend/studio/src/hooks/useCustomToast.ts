import i18n from "i18next"
import { toast } from "sonner"

const useCustomToast = () => {
  const showSuccessToast = (description: string) => {
    toast.success(i18n.t("apiErrors.successTitle"), {
      description,
    })
  }

  const showErrorToast = (description: string) => {
    toast.error(i18n.t("apiErrors.errorTitle"), {
      description,
    })
  }

  return { showSuccessToast, showErrorToast }
}

export default useCustomToast

import { Modal } from "@/components/ui/Modal";

export function SlideOver({
  isOpen,
  title,
  onClose,
  children,
}: {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal isOpen={isOpen} title={title} onClose={onClose} side>
      {children}
    </Modal>
  );
}

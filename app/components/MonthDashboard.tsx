"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FinancialInputs } from "./financialInputs";
import { SectionModal } from "./SectionModal";
import { DateInput } from "./dateInput";
import { FinancialSectionData } from "../types";

interface Props {
  sections: FinancialSectionData[];
  date: Date;
  setSections: (sections: FinancialSectionData[]) => void;
  addSection: (section: FinancialSectionData) => void;
}
export function MonthDashboard({
  sections,
  date,
  setSections,
  addSection,
}: Readonly<Props>) {
  const [allSectionsOpen, setAllSectionsOpen] = useState(false);

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-x-4 w-full px-4 md:pl-4 md:pr-2 mt-4 md:mt-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
          <DateInput date={date} />
          <SectionModal
            date={date}
            onSectionAddition={addSection}
            modalTitle="Add Account"
            givenAsset={"ASSET"}
            trigger={
              <Button variant="primary" size="lg" className="w-full md:w-auto md:mr-4">
                Add Account
              </Button>
            }
          />
        </div>
        <Button
          className="w-full md:w-auto md:mr-4 md:ml-auto"
          variant="primary"
          size="lg"
          onClick={() => setAllSectionsOpen(!allSectionsOpen)}
        >
          Toggle All Accounts
        </Button>
      </div>

      <div className="w-full">
        <FinancialInputs
          sections={sections}
          date={date}
          setSections={setSections}
          allSectionsOpen={allSectionsOpen}
        />
      </div>
    </>
  );
}
